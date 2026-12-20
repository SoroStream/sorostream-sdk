import { describe, it, expect, vi } from 'vitest';
import { useCreateStream, type CreateStreamClientLike } from '../src/useCreateStream.js';
import type { CreateStreamDryRunResult, CreateStreamParams } from '../../../src/types.js';
import { assertStellarAddress } from '../../../src/utils.js';

const RECIPIENT = assertStellarAddress('GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ');
const TOKEN = assertStellarAddress('CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T');

const DRY_RUN_PARAMS: CreateStreamParams = {
  recipient: RECIPIENT,
  token: TOKEN,
  amount: 5_000_000n,
  durationSeconds: 7200,
  autoRenew: false,
  dryRun: true,
};

describe('Vue CreateStreamClientLike & useCreateStream dry-run narrowing (#1164)', () => {
  it('accepts a CreateStreamClientLike resolving to CreateStreamDryRunResult and narrows txResult without assuming txHash', async () => {
    const dryRunResult: CreateStreamDryRunResult = {
      dryRun: true,
      simulated: true,
      expectedFee: '10200',
      minResourceFee: '10100',
      result: { cost: { cpuInsns: '50000' } },
      params: DRY_RUN_PARAMS,
    };

    const dryRunClient: CreateStreamClientLike = {
      createStream: vi.fn(async (): Promise<CreateStreamDryRunResult> => dryRunResult),
    };

    const { create, loading, error, txResult } = useCreateStream(dryRunClient);

    const returned = await create(DRY_RUN_PARAMS);

    expect(loading.value).toBe(false);
    expect(error.value).toBeNull();
    expect(returned).toEqual(dryRunResult);
    expect(txResult.value).toEqual(dryRunResult);

    // Confirm runtime and compile-time narrowing distinguishes dry-run from real tx result
    const current = txResult.value;
    expect(current).not.toBeNull();
    if (current && 'dryRun' in current) {
      expect(current.dryRun).toBe(true);
      expect(current.simulated).toBe(true);
      expect(current.expectedFee).toBe('10200');
      expect(current.minResourceFee).toBe('10100');
      expect(current.params).toEqual(DRY_RUN_PARAMS);
      expect('txHash' in current).toBe(false);
      expect('streamId' in current).toBe(false);
    } else {
      throw new Error('Expected txResult.value to narrow to CreateStreamDryRunResult');
    }
  });

  it('narrows cleanly across sequential dry-run and real transaction calls on the same composable', async () => {
    const dryRunResult: CreateStreamDryRunResult = {
      dryRun: true,
      simulated: true,
      expectedFee: '15000',
      minResourceFee: '14900',
      result: null,
      params: DRY_RUN_PARAMS,
    };
    const liveResult = { streamId: 'stream-99', txHash: 'abc123def456' };

    const client: CreateStreamClientLike = {
      createStream: vi
        .fn()
        .mockResolvedValueOnce(dryRunResult)
        .mockResolvedValueOnce(liveResult),
    };

    const { create, txResult } = useCreateStream(client);

    await create(DRY_RUN_PARAMS);
    expect(txResult.value && 'dryRun' in txResult.value).toBe(true);

    await create({ ...DRY_RUN_PARAMS, dryRun: false });
    const afterLive = txResult.value;
    expect(afterLive && 'txHash' in afterLive).toBe(true);
    if (afterLive && 'txHash' in afterLive) {
      expect(afterLive.streamId).toBe('stream-99');
      expect(afterLive.txHash).toBe('abc123def456');
    } else {
      throw new Error('Expected txResult.value to narrow to live transaction result');
    }
  });
});
