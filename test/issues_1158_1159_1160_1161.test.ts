/**
 * Tests for issues #1158, #1159, #1160, #1161
 *
 * #1158 — toRatePerSecond / fromRatePerSecond are exact inverses only when the
 *         original amount is evenly divisible by the unit's second count.
 * #1159 — watchStreamDrift computes each drift diff relative to the most
 *         recent known state, not the original stream passed in.
 * #1160 — isStreamExpiring / isStreamStalled return false for Paused streams.
 * #1161 — watchClaimable fires onStreamCompleted based on wall-clock time even
 *         while the reconcile() call is pending or failing.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  toRatePerSecond,
  fromRatePerSecond,
  watchStreamDrift,
  watchClaimable,
  isStreamExpiring,
  isStreamStalled,
} from '../src/utils.js';
import type { RateUnit } from '../src/utils.js';
import type { Stream, StreamDrift, StreamCompletedSummary } from '../src/types.js';

function makeStream(overrides: Partial<Stream> = {}): Stream {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: 'stream-1',
    sender: 'GSENDER',
    recipient: 'GRECIPIENT',
    token: 'GTOKEN',
    deposit: 3_600_000n,
    flowRate: 1_000n,
    startTime: now - 100,
    endTime: now + 3_500,
    lastWithdrawTime: now - 100,
    status: 'Active',
    autoRenew: false,
    ...overrides,
  } as Stream;
}

const UNIT_SECONDS: Record<RateUnit, bigint> = {
  second: 1n,
  minute: 60n,
  hour: 3_600n,
  day: 86_400n,
  week: 604_800n,
};

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1158 — lossy round trip for non-divisible amounts
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1158: toRatePerSecond / fromRatePerSecond round trip', () => {
  const units = Object.keys(UNIT_SECONDS) as RateUnit[];

  it.each(units)('is an exact round trip when amount is divisible by the %s length', (unit) => {
    const amount = UNIT_SECONDS[unit] * 12_345n;
    expect(fromRatePerSecond(toRatePerSecond(amount, unit), unit)).toBe(amount);
  });

  it.each(units.filter((u) => u !== 'second'))(
    'truncates (loses amount % unitSeconds) when amount is not divisible by the %s length',
    (unit) => {
      const unitSeconds = UNIT_SECONDS[unit];
      const amount = unitSeconds * 12_345n + 7n;
      const roundTripped = fromRatePerSecond(toRatePerSecond(amount, unit), unit);

      expect(roundTripped).not.toBe(amount);
      expect(roundTripped).toBeLessThan(amount);
      expect(amount - roundTripped).toBe(amount % unitSeconds);
      expect(roundTripped).toBe(unitSeconds * 12_345n);
    },
  );

  it('collapses to 0n when amount is smaller than the unit length', () => {
    // 59 stroops per minute is less than 1 stroop per second.
    expect(toRatePerSecond(59n, 'minute')).toBe(0n);
    expect(fromRatePerSecond(toRatePerSecond(59n, 'minute'), 'minute')).toBe(0n);
  });

  it('is always exact for unit="second" (unit length of 1)', () => {
    for (const amount of [1n, 7n, 59n, 1_000_003n]) {
      expect(fromRatePerSecond(toRatePerSecond(amount, 'second'), 'second')).toBe(amount);
    }
  });

  it('fromRatePerSecond -> toRatePerSecond is always exact (multiplication is lossless)', () => {
    for (const unit of units) {
      for (const rate of [1n, 7n, 123_457n]) {
        expect(toRatePerSecond(fromRatePerSecond(rate, unit), unit)).toBe(rate);
      }
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1159 — watchStreamDrift diffs against the latest known state
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1159: watchStreamDrift uses the updated current reference', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes the second drift relative to the first drift result, not the original stream', async () => {
    const original = makeStream({ deposit: 100n, status: 'Active' });
    const first = { ...original, deposit: 200n };
    const second = { ...first, status: 'Completed' as const };

    const fetchOnChain = vi
      .fn<() => Promise<Stream>>()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const onDrift = vi.fn<(diffs: StreamDrift[], fresh: Stream) => void>();

    const stop = watchStreamDrift(original, fetchOnChain, onDrift, { intervalMs: 1_000 });

    // Immediate first check.
    await vi.advanceTimersByTimeAsync(0);
    expect(onDrift).toHaveBeenCalledTimes(1);
    const [firstDiffs, firstFresh] = onDrift.mock.calls[0]!;
    expect(firstDiffs).toEqual([{ field: 'deposit', cached: 100n, onChain: 200n }]);
    expect(firstFresh).toBe(first);

    // Second check on the interval.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onDrift).toHaveBeenCalledTimes(2);
    const [secondDiffs, secondFresh] = onDrift.mock.calls[1]!;
    // Deposit must NOT be reported again — it was already absorbed into `current`.
    expect(secondDiffs.map((d) => d.field)).toEqual(['status']);
    expect(secondDiffs[0]).toEqual({ field: 'status', cached: 'Active', onChain: 'Completed' });
    expect(secondFresh).toBe(second);

    stop();
  });

  it('does not re-fire when the next fetch matches the previous drift result', async () => {
    const original = makeStream({ deposit: 100n });
    const drifted = { ...original, deposit: 500n };

    const fetchOnChain = vi.fn<() => Promise<Stream>>().mockResolvedValue({ ...drifted });
    const onDrift = vi.fn();

    const stop = watchStreamDrift(original, fetchOnChain, onDrift, { intervalMs: 1_000 });

    await vi.advanceTimersByTimeAsync(0);
    expect(onDrift).toHaveBeenCalledTimes(1);

    // Two more cycles return the same (already drifted) state — compared to the
    // original stream this would still be drift, so no call proves `current` moved.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fetchOnChain).toHaveBeenCalledTimes(3);
    expect(onDrift).toHaveBeenCalledTimes(1);

    stop();
  });

  it('updates current even on a cycle with no drift, so later diffs use that state', async () => {
    const original = makeStream({ flowRate: 1_000n, endTime: 5_000 });
    const a = { ...original, flowRate: 2_000n };
    const b = { ...a }; // no drift relative to a
    const c = { ...b, endTime: 6_000 };

    const fetchOnChain = vi
      .fn<() => Promise<Stream>>()
      .mockResolvedValueOnce(a)
      .mockResolvedValueOnce(b)
      .mockResolvedValueOnce(c);
    const onDrift = vi.fn<(diffs: StreamDrift[], fresh: Stream) => void>();

    const stop = watchStreamDrift(original, fetchOnChain, onDrift, { intervalMs: 1_000 });

    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onDrift).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(onDrift).toHaveBeenCalledTimes(2);
    const [diffs] = onDrift.mock.calls[1]!;
    expect(diffs).toEqual([{ field: 'endTime', cached: 5_000, onChain: 6_000 }]);

    stop();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1160 — Paused streams are neither expiring nor stalled
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1160: isStreamExpiring / isStreamStalled with Paused status', () => {
  const now = Math.floor(Date.now() / 1000);
  // Fields that would make an Active stream both expiring and stalled.
  const expiringAndStalled: Partial<Stream> = {
    endTime: now + 60, // ends in 1 minute (< 24h default threshold)
    lastWithdrawTime: now - 30 * 86_400, // last withdraw 30 days ago (> 7d default)
  };

  it('sanity: the same fields on an Active stream are expiring and stalled', () => {
    const active = makeStream({ ...expiringAndStalled, status: 'Active' });
    expect(isStreamExpiring(active)).toBe(true);
    expect(isStreamStalled(active)).toBe(true);
  });

  it('isStreamExpiring returns false for a Paused stream near its end time', () => {
    const paused = makeStream({ ...expiringAndStalled, status: 'Paused', pausedAt: now - 10 });
    expect(isStreamExpiring(paused)).toBe(false);
    expect(isStreamExpiring(paused, 10 * 86_400)).toBe(false);
  });

  it('isStreamStalled returns false for a Paused stream with an old lastWithdrawTime', () => {
    const paused = makeStream({ ...expiringAndStalled, status: 'Paused', pausedAt: now - 10 });
    expect(isStreamStalled(paused)).toBe(false);
    expect(isStreamStalled(paused, 1)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1161 — completion fires from wall-clock time while reconcile is pending
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1161: watchClaimable onStreamCompleted with pending reconcile', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires onStreamCompleted after endTime even though reconcile() never resolves', async () => {
    const now = Math.floor(Date.now() / 1000);
    const stream = makeStream({ endTime: now + 1 });

    // reconcile() is invoked but its promise never settles.
    const reconcile = vi.fn<() => Promise<bigint>>(() => new Promise<bigint>(() => {}));
    const onTick = vi.fn();
    const onCompleted = vi.fn<(id: string, summary: StreamCompletedSummary) => void>();

    const stop = watchClaimable(stream, reconcile, onTick, {
      tickMs: 100,
      reconcileMs: 250,
      onStreamCompleted: onCompleted,
    });

    // Before endTime: reconcile has been kicked off but is still pending.
    await vi.advanceTimersByTimeAsync(500);
    expect(reconcile).toHaveBeenCalled();
    expect(onCompleted).not.toHaveBeenCalled();

    // Cross endTime on the wall clock while reconcile is still in flight.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    const [id, summary] = onCompleted.mock.calls[0]!;
    expect(id).toBe(stream.id);
    expect(summary).toEqual({
      streamId: stream.id,
      totalStreamed: stream.deposit,
      endTime: stream.endTime,
    });

    // Still fires exactly once.
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onCompleted).toHaveBeenCalledTimes(1);

    stop();
  });

  it('fires onStreamCompleted after endTime even though every reconcile() rejects', async () => {
    const now = Math.floor(Date.now() / 1000);
    const stream = makeStream({ endTime: now + 1 });

    const reconcile = vi.fn<() => Promise<bigint>>().mockRejectedValue(new Error('rpc down'));
    const onCompleted = vi.fn();

    const stop = watchClaimable(stream, reconcile, vi.fn(), {
      tickMs: 100,
      reconcileMs: 250,
      onStreamCompleted: onCompleted,
    });

    await vi.advanceTimersByTimeAsync(1_500);
    expect(reconcile).toHaveBeenCalled();
    expect(onCompleted).toHaveBeenCalledTimes(1);

    stop();
  });

  it('does not fire before endTime just because a reconcile() is pending', async () => {
    const now = Math.floor(Date.now() / 1000);
    const stream = makeStream({ endTime: now + 60 });

    const reconcile = vi.fn<() => Promise<bigint>>(() => new Promise<bigint>(() => {}));
    const onCompleted = vi.fn();

    const stop = watchClaimable(stream, reconcile, vi.fn(), {
      tickMs: 100,
      reconcileMs: 250,
      onStreamCompleted: onCompleted,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    expect(reconcile).toHaveBeenCalled();
    expect(onCompleted).not.toHaveBeenCalled();

    stop();
  });
});
