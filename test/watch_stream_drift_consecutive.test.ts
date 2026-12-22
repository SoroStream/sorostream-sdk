import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { watchStreamDrift, assertStellarAddress } from '../src/utils.js';
import type { PositiveFlowRate, Stream, StreamDrift } from '../src/types.js';

const SENDER = assertStellarAddress('GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ');
const RECIPIENT = assertStellarAddress('GB7TAYRUZGE6TVT7NHP5SMIZRNQA6PLM423EYISAOAP3MKYIQMVYP2JO');
const TOKEN = assertStellarAddress('CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T');

function makeStream(overrides: Partial<Stream> = {}): Stream {
  return {
    id: 'stream-drift-1',
    sender: SENDER,
    recipient: RECIPIENT,
    token: TOKEN,
    deposit: 1_000n,
    flowRate: 10n as PositiveFlowRate,
    startTime: 1_000,
    endTime: 2_000,
    lastWithdrawTime: 1_000,
    status: 'Active',
    autoRenew: false,
    ...overrides,
  };
}

describe('watchStreamDrift consecutive drift tracking (#1159)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('computes each consecutive drift event relative to the previously fetched state, not the original input stream', async () => {
    const s0 = makeStream({ deposit: 1_000n, endTime: 2_000, status: 'Active' });
    const s1 = makeStream({ deposit: 1_500n, endTime: 2_000, status: 'Active' });
    const s2 = makeStream({ deposit: 1_500n, endTime: 2_500, status: 'Active' });
    const s3 = makeStream({ deposit: 2_000n, endTime: 2_500, status: 'Paused' });
    const s4 = makeStream({ deposit: 2_000n, endTime: 2_500, status: 'Paused' });

    const fetchOnChain = vi
      .fn<() => Promise<Stream>>()
      .mockResolvedValueOnce(s1)
      .mockResolvedValueOnce(s2)
      .mockResolvedValueOnce(s3)
      .mockResolvedValueOnce(s4);

    const events: Array<{ diffs: StreamDrift[]; fresh: Stream }> = [];
    const stop = watchStreamDrift(
      s0,
      fetchOnChain,
      (diffs, fresh) => events.push({ diffs, fresh }),
      { intervalMs: 1_000 },
    );

    // Cycle 1 (immediate check): s0 -> s1 (deposit 1000n -> 1500n)
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toHaveLength(1);
    expect(events[0].fresh).toBe(s1);
    expect(events[0].diffs).toEqual([
      { field: 'deposit', cached: 1_000n, onChain: 1_500n },
    ]);

    // Cycle 2: s1 -> s2 (only endTime changed; deposit 1500n must NOT re-report drift against s0)
    await vi.advanceTimersByTimeAsync(1_000);
    expect(events).toHaveLength(2);
    expect(events[1].fresh).toBe(s2);
    expect(events[1].diffs).toEqual([
      { field: 'endTime', cached: 2_000, onChain: 2_500 },
    ]);

    // Cycle 3: s2 -> s3 (deposit cached value must be s2's 1500n, NOT s0's 1000n)
    await vi.advanceTimersByTimeAsync(1_000);
    expect(events).toHaveLength(3);
    expect(events[2].fresh).toBe(s3);
    expect(events[2].diffs).toEqual([
      { field: 'status', cached: 'Active', onChain: 'Paused' },
      { field: 'deposit', cached: 1_500n, onChain: 2_000n },
    ]);

    // Cycle 4: s3 -> s4 (identical to s3 -> zero drift even though s4 differs from s0)
    await vi.advanceTimersByTimeAsync(1_000);
    expect(events).toHaveLength(3);

    stop();
  });
});
