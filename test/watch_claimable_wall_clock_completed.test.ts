import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { watchClaimable, assertStellarAddress } from '../src/utils.js';
import type { PositiveFlowRate, Stream } from '../src/types.js';

const SENDER = assertStellarAddress('GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ');
const RECIPIENT = assertStellarAddress('GB7TAYRUZGE6TVT7NHP5SMIZRNQA6PLM423EYISAOAP3MKYIQMVYP2JO');
const TOKEN = assertStellarAddress('CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T');

const START_SEC = 1_750_000_000;

function makeStream(endTimeSec: number): Stream {
  return {
    id: 'stream-wc-1161',
    sender: SENDER,
    recipient: RECIPIENT,
    token: TOKEN,
    deposit: 100_000n,
    flowRate: 1_000n as PositiveFlowRate,
    startTime: START_SEC,
    endTime: endTimeSec,
    lastWithdrawTime: START_SEC,
    status: 'Active',
    autoRenew: false,
  };
}

describe('watchClaimable maybeFireCompleted wall-clock behavior (#1161)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START_SEC * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fires onStreamCompleted based on wall-clock time even while an in-flight reconcile() call is still pending', async () => {
    const stream = makeStream(START_SEC + 5); // ends 5 seconds from START_SEC
    let resolveReconcile!: (val: bigint) => void;
    const reconcile = vi.fn(
      () =>
        new Promise<bigint>((resolve) => {
          resolveReconcile = resolve;
        }),
    );
    const onTick = vi.fn();
    const onStreamCompleted = vi.fn();

    const stop = watchClaimable(stream, reconcile, onTick, {
      tickMs: 1_000,
      reconcileMs: 2_000,
      onStreamCompleted,
    });

    // Advance 2s: reconcile starts and stays pending; stream not yet ended
    await vi.advanceTimersByTimeAsync(2_000);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(onStreamCompleted).not.toHaveBeenCalled();

    // Advance another 3s (now === endTime) while reconcile() is STILL pending
    await vi.advanceTimersByTimeAsync(3_000);
    expect(onStreamCompleted).toHaveBeenCalledTimes(1);
    expect(onStreamCompleted).toHaveBeenCalledWith(stream.id, {
      streamId: stream.id,
      totalStreamed: stream.deposit,
      endTime: stream.endTime,
    });

    // Even when the pending reconcile() finally resolves later, onStreamCompleted must NOT fire a second time
    resolveReconcile(stream.deposit);
    await Promise.resolve();
    await Promise.resolve();
    expect(onStreamCompleted).toHaveBeenCalledTimes(1);

    stop();
  });

  it('fires onStreamCompleted based on wall-clock time even when reconcile() persistently fails', async () => {
    const stream = makeStream(START_SEC + 3);
    const reconcile = vi.fn().mockRejectedValue(new Error('RPC timeout'));
    const onTick = vi.fn();
    const onStreamCompleted = vi.fn();

    const stop = watchClaimable(stream, reconcile, onTick, {
      tickMs: 1_000,
      reconcileMs: 1_000,
      onStreamCompleted,
    });

    await vi.advanceTimersByTimeAsync(2_000);
    expect(reconcile).toHaveBeenCalledTimes(2);
    expect(onStreamCompleted).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(onStreamCompleted).toHaveBeenCalledTimes(1);
    expect(onStreamCompleted).toHaveBeenCalledWith(stream.id, {
      streamId: stream.id,
      totalStreamed: stream.deposit,
      endTime: stream.endTime,
    });

    stop();
  });
});
