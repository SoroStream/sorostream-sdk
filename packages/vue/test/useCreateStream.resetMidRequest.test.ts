import { describe, it, expect, vi } from 'vitest';
import { useCreateStream, type CreateStreamClientLike } from '../src/useCreateStream.js';
import type { CreateStreamParams } from '../../../src/types.js';
import { assertStellarAddress } from '../../../src/utils.js';

const RECIPIENT = assertStellarAddress('GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ');
const TOKEN = assertStellarAddress('CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T');

const VALID_PARAMS: CreateStreamParams = {
  recipient: RECIPIENT,
  token: TOKEN,
  amount: 1_000_000n,
  durationSeconds: 3600,
  autoRenew: false,
};

describe('Vue useCreateStream.reset() mid-request behavior (#1163)', () => {
  it('clears error and txResult while intentionally leaving loading untouched during an in-flight create() that resolves', async () => {
    let resolveCreate!: (value: { streamId: string; txHash: string }) => void;
    const createStream = vi.fn(
      () =>
        new Promise<{ streamId: string; txHash: string }>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const client: CreateStreamClientLike = { createStream };

    const { create, loading, error, txResult, reset } = useCreateStream(client);

    // Seed stale values, then start an in-flight create()
    const inFlight = create(VALID_PARAMS);
    expect(loading.value).toBe(true);

    // Simulate external state present before reset() is called mid-flight
    error.value = new Error('stale error');
    txResult.value = { streamId: 'stale', txHash: 'stale-hash' };

    reset();

    // reset() clears error and txResult, but leaves loading === true untouched
    expect(error.value).toBeNull();
    expect(txResult.value).toBeNull();
    expect(loading.value).toBe(true);

    // When the in-flight call resolves, its finally block clears loading cleanly
    resolveCreate({ streamId: 'stream-42', txHash: 'hash-42' });
    const settled = await inFlight;

    expect(settled).toEqual({ streamId: 'stream-42', txHash: 'hash-42' });
    expect(txResult.value).toEqual({ streamId: 'stream-42', txHash: 'hash-42' });
    expect(error.value).toBeNull();
    expect(loading.value).toBe(false);
  });

  it('leaves loading true through mid-request reset() and clears loading via finally when the request rejects', async () => {
    let rejectCreate!: (reason: Error) => void;
    const createStream = vi.fn(
      () =>
        new Promise<{ streamId: string; txHash: string }>((_resolve, reject) => {
          rejectCreate = reject;
        }),
    );
    const client: CreateStreamClientLike = { createStream };

    const { create, loading, error, txResult, reset } = useCreateStream(client);

    const inFlight = create(VALID_PARAMS);
    expect(loading.value).toBe(true);

    reset();
    expect(loading.value).toBe(true);
    expect(error.value).toBeNull();
    expect(txResult.value).toBeNull();

    rejectCreate(new Error('network failure'));
    await expect(inFlight).rejects.toThrow('network failure');

    expect(loading.value).toBe(false);
    expect(error.value?.message).toBe('network failure');
    expect(txResult.value).toBeNull();
  });
});
