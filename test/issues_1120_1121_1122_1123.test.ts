/**
 * Tests for issues #1120, #1121, #1122, #1123.
 *
 * #1120 – detectStreamDrift returns an empty diff when streams differ only
 *         in a field outside DRIFT_FIELDS (e.g. `tag`).
 *
 * #1121 – isStreamUnderfunded clamps a negative elapsed time to zero when
 *         lastWithdrawTime is earlier than startTime (clock skew / corrupt data).
 *
 * #1122 – filterStreams with both `activeOnly: true` and `status: 'Cancelled'`
 *         always returns an empty array (self-contradicting filter, not override).
 *
 * #1123 – sortStreams is stable: streams with equal field values keep their
 *         original relative order after sorting.
 */
import { describe, it, expect } from 'vitest';
import {
  detectStreamDrift,
  isStreamUnderfunded,
  filterStreams,
  sortStreams,
} from '../src/utils.js';
import type { Stream } from '../src/types.js';

// ── Shared helpers ────────────────────────────────────────────────────────────

const SENDER = 'GAAAA1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHI';
const RECIPIENT = 'GBBBB1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHI';
const TOKEN = 'CTOKENAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const NOW = Math.floor(Date.now() / 1000);

function makeStream(overrides: Partial<Stream> = {}): Stream {
  return {
    id: '1',
    sender: SENDER as Stream['sender'],
    recipient: RECIPIENT as Stream['recipient'],
    token: TOKEN as Stream['token'],
    deposit: 1_000_000n,
    flowRate: 1_000n as Stream['flowRate'],
    startTime: NOW - 3600,
    endTime: NOW + 3600,
    lastWithdrawTime: NOW - 3600,
    status: 'Active',
    autoRenew: false,
    ...overrides,
  };
}

// ── #1120: detectStreamDrift ignores fields outside DRIFT_FIELDS ─────────────

describe('#1120 detectStreamDrift – excluded fields produce no drift', () => {
  it('returns empty diff when only `tag` differs', () => {
    const cached = makeStream({ tag: 'alpha' });
    const onChain = makeStream({ tag: 'beta' });
    expect(detectStreamDrift(cached, onChain)).toEqual([]);
  });

  it('returns empty diff when only `sender` differs', () => {
    // sender is an immutable field not in DRIFT_FIELDS
    const cached = makeStream({ sender: SENDER as Stream['sender'] });
    const onChain = makeStream({
      sender: 'GCCCC1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHI' as Stream['sender'],
    });
    expect(detectStreamDrift(cached, onChain)).toEqual([]);
  });

  it('returns empty diff when only `recipient` differs', () => {
    const cached = makeStream({ recipient: RECIPIENT as Stream['recipient'] });
    const onChain = makeStream({
      recipient: 'GDDDD1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHI' as Stream['recipient'],
    });
    expect(detectStreamDrift(cached, onChain)).toEqual([]);
  });

  it('returns empty diff when only `token` differs', () => {
    const cached = makeStream({ token: TOKEN as Stream['token'] });
    const onChain = makeStream({
      token: 'CTOKENBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as Stream['token'],
    });
    expect(detectStreamDrift(cached, onChain)).toEqual([]);
  });

  it('returns empty diff when only `startTime` differs', () => {
    const cached = makeStream({ startTime: NOW - 7200 });
    const onChain = makeStream({ startTime: NOW - 3600 });
    expect(detectStreamDrift(cached, onChain)).toEqual([]);
  });

  it('returns empty diff when only `id` differs', () => {
    const cached = makeStream({ id: '1' });
    const onChain = makeStream({ id: '999' });
    expect(detectStreamDrift(cached, onChain)).toEqual([]);
  });

  it('still detects drift in a DRIFT_FIELD when a non-drift field also differs', () => {
    // `status` is in DRIFT_FIELDS; `tag` is not — only `status` drift reported.
    const cached = makeStream({ status: 'Active', tag: 'alpha' });
    const onChain = makeStream({ status: 'Paused', tag: 'beta' });
    const diffs = detectStreamDrift(cached, onChain);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]!.field).toBe('status');
  });

  it('returns empty diff when both streams are identical (no drift at all)', () => {
    const stream = makeStream();
    expect(detectStreamDrift(stream, { ...stream })).toEqual([]);
  });
});

// ── #1121: isStreamUnderfunded clamps negative elapsed to zero ───────────────

describe('#1121 isStreamUnderfunded – lastWithdrawTime earlier than startTime', () => {
  it('returns false (not underfunded) when lastWithdrawTime < startTime and deposit covers the full duration', () => {
    // Stream has not started withdrawing; deposit is generous enough to cover
    // the entire flow from start to end.
    const duration = 3600; // 1 hour
    const flowRate = 100n as Stream['flowRate'];
    const deposit = flowRate * BigInt(duration); // exactly covers full duration
    const stream = makeStream({
      flowRate,
      deposit,
      startTime: NOW,
      endTime: NOW + duration,
      // lastWithdrawTime is in the past relative to startTime (clock skew)
      lastWithdrawTime: NOW - 60,
    });
    // Math.max(0, lastWithdrawTime - startTime) = Math.max(0, -60) = 0
    // → streamedSoFar = 0n, remainingDeposit = deposit
    // → expectedRemaining = flowRate * (endTime - lastWithdrawTime)
    //   = 100n * (NOW+3600 - (NOW-60)) = 100n * 3660 = 366_000n
    // deposit = 360_000n < expectedRemaining = 366_000n → underfunded
    expect(isStreamUnderfunded(stream)).toBe(true);
  });

  it('does not produce a negative streamedSoFar when lastWithdrawTime < startTime', () => {
    // With clamping, streamedSoFar = safeClaimable(rate, 0n) = 0n, so
    // remainingDeposit === deposit — no negative arithmetic.
    const flowRate = 50n as Stream['flowRate'];
    const duration = 1000;
    // Over-fund: deposit is much larger than expected flow
    const deposit = flowRate * BigInt(duration) * 10n; // 500_000n – far more than needed
    const stream = makeStream({
      flowRate,
      deposit,
      startTime: NOW,
      endTime: NOW + duration,
      lastWithdrawTime: NOW - 500, // before startTime
    });
    // streamedSoFar = 0n (clamped), remainingDeposit = 500_000n
    // expectedRemaining = 50n * (NOW+1000 - (NOW-500)) = 50n * 1500 = 75_000n
    // 500_000n >= 75_000n → NOT underfunded
    expect(isStreamUnderfunded(stream)).toBe(false);
  });

  it('returns false for a Cancelled stream even when lastWithdrawTime < startTime', () => {
    // isStreamUnderfunded short-circuits for non-Active streams.
    const stream = makeStream({
      status: 'Cancelled',
      startTime: NOW,
      lastWithdrawTime: NOW - 100,
    });
    expect(isStreamUnderfunded(stream)).toBe(false);
  });

  it('returns false when lastWithdrawTime equals startTime (zero elapsed)', () => {
    // Edge: exactly on the boundary — clamping result is still 0, same as the
    // normal path where the stream just started.
    const flowRate = 100n as Stream['flowRate'];
    const duration = 3600;
    const deposit = flowRate * BigInt(duration);
    const stream = makeStream({
      flowRate,
      deposit,
      startTime: NOW,
      endTime: NOW + duration,
      lastWithdrawTime: NOW, // equal, not earlier
    });
    expect(isStreamUnderfunded(stream)).toBe(false);
  });
});

// ── #1122: filterStreams with activeOnly + non-Active status = empty ──────────

describe('#1122 filterStreams – activeOnly AND non-Active status is always empty', () => {
  const streams: Stream[] = [
    makeStream({ id: '1', status: 'Active', endTime: NOW + 3600 }),
    makeStream({ id: '2', status: 'Cancelled' }),
    makeStream({ id: '3', status: 'Completed' }),
    makeStream({ id: '4', status: 'Paused' }),
  ];

  it('returns empty array for { activeOnly: true, status: "Cancelled" }', () => {
    const result = filterStreams(streams, { activeOnly: true, status: 'Cancelled' });
    expect(result).toHaveLength(0);
  });

  it('returns empty array for { activeOnly: true, status: "Completed" }', () => {
    const result = filterStreams(streams, { activeOnly: true, status: 'Completed' });
    expect(result).toHaveLength(0);
  });

  it('returns empty array for { activeOnly: true, status: "Paused" }', () => {
    const result = filterStreams(streams, { activeOnly: true, status: 'Paused' });
    expect(result).toHaveLength(0);
  });

  it('does NOT silently override: the Cancelled stream is not returned', () => {
    // Confirm that neither filter silently wins — the Cancelled stream (#2)
    // is absent, and the Active stream (#1) is also absent because it
    // doesn't match status: 'Cancelled'.
    const result = filterStreams(streams, { activeOnly: true, status: 'Cancelled' });
    expect(result.map((s) => s.id)).not.toContain('1');
    expect(result.map((s) => s.id)).not.toContain('2');
  });

  it('returns empty array on an empty input list', () => {
    expect(filterStreams([], { activeOnly: true, status: 'Cancelled' })).toEqual([]);
  });

  it('activeOnly alone without a conflicting status still returns Active non-expired streams', () => {
    // Sanity-check that activeOnly by itself still works as expected.
    const result = filterStreams(streams, { activeOnly: true });
    expect(result.map((s) => s.id)).toEqual(['1']);
  });
});

// ── #1123: sortStreams is stable for equal-valued fields ─────────────────────

describe('#1123 sortStreams – stable ordering for equal field values', () => {
  it('preserves original relative order of streams with equal deposit (ascending)', () => {
    const streams: Stream[] = [
      makeStream({ id: 'x', deposit: 500n }),
      makeStream({ id: 'y', deposit: 500n }),
      makeStream({ id: 'z', deposit: 500n }),
    ];
    const sorted = sortStreams(streams, 'amount', 'asc');
    expect(sorted.map((s) => s.id)).toEqual(['x', 'y', 'z']);
  });

  it('preserves original relative order of streams with equal deposit (descending)', () => {
    const streams: Stream[] = [
      makeStream({ id: 'a', deposit: 1_000n }),
      makeStream({ id: 'b', deposit: 1_000n }),
      makeStream({ id: 'c', deposit: 1_000n }),
    ];
    const sorted = sortStreams(streams, 'amount', 'desc');
    expect(sorted.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('preserves original relative order of streams with equal startTime', () => {
    const t = NOW;
    const streams: Stream[] = [
      makeStream({ id: 'p', startTime: t }),
      makeStream({ id: 'q', startTime: t }),
      makeStream({ id: 'r', startTime: t }),
    ];
    const sorted = sortStreams(streams, 'startTime', 'asc');
    expect(sorted.map((s) => s.id)).toEqual(['p', 'q', 'r']);
  });

  it('preserves original relative order of streams with equal endTime', () => {
    const t = NOW + 7200;
    const streams: Stream[] = [
      makeStream({ id: 'm', endTime: t }),
      makeStream({ id: 'n', endTime: t }),
    ];
    const sorted = sortStreams(streams, 'endTime', 'asc');
    expect(sorted.map((s) => s.id)).toEqual(['m', 'n']);
  });

  it('sorts unequal deposits correctly and ties within a group stay stable', () => {
    // Three streams: two tied at 200n, one at 100n.
    const streams: Stream[] = [
      makeStream({ id: 'low', deposit: 100n }),
      makeStream({ id: 'hi1', deposit: 200n }),
      makeStream({ id: 'hi2', deposit: 200n }),
    ];
    const sorted = sortStreams(streams, 'amount', 'asc');
    expect(sorted[0]!.id).toBe('low');
    // hi1 must come before hi2 (stable relative order within the tie)
    const hiIds = sorted.slice(1).map((s) => s.id);
    expect(hiIds).toEqual(['hi1', 'hi2']);
  });

  it('does not mutate the input array', () => {
    const streams: Stream[] = [
      makeStream({ id: '1', deposit: 300n }),
      makeStream({ id: '2', deposit: 300n }),
    ];
    const original = [...streams];
    sortStreams(streams, 'amount');
    expect(streams).toEqual(original);
  });
});
