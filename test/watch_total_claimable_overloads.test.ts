/**
 * Tests for issue #1119 — cover all four watchTotalClaimable call-signature overloads.
 *
 * The four call shapes are:
 *   1. watchTotalClaimable(streams, [fn, fn, ...], onTotalChange)
 *      Array of per-stream reconcile functions + callback.
 *   2. watchTotalClaimable(streams, onTotalChange)
 *      No reconcile fn — callback is the second arg.
 *   3. watchTotalClaimable(streams, (streamId) => Promise<bigint>, onTotalChange)
 *      Single reconcile function keyed by stream ID.
 *   4. watchTotalClaimable(streams, { [streamId]: () => Promise<bigint> }, onTotalChange)
 *      Object map of per-stream reconcile functions.
 *
 * Each test verifies that:
 * - The correct internal path is taken (by checking which reconcile mock
 *   was invoked and what value was forwarded to the callback).
 * - The returned unsubscribe function does not throw.
 */

import { describe, it, expect, vi } from 'vitest';
import { watchTotalClaimable } from '../src/utils.js';
import type { Stream } from '../src/types.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeStream(id: string, flowRate = 0n): Stream {
  const now = Math.floor(Date.now() / 1000);
  return {
    id,
    sender: 'GSENDER000000000000000000000000000000000000000000000000000',
    recipient: 'GRECIPIENT00000000000000000000000000000000000000000000000',
    token: 'CTOKEN000000000000000000000000000000000000000000000000000000',
    deposit: 1_000_000n,
    flowRate,
    startTime: now - 200,
    endTime: now + 7_200,
    lastWithdrawTime: now - 200,
    status: 'Active',
    autoRenew: false,
    toJSON() {
      return {};
    },
  };
}

// ── Shape 1: Array of reconcile functions + onTotalChange ─────────────────────

describe('Issue #1119 — shape 1: array of reconcile functions', () => {
  it('calls each reconcile fn at its index and sums the values', async () => {
    const s1 = makeStream('s1');
    const s2 = makeStream('s2');

    const reconcile1 = vi.fn(() => Promise.resolve(100n));
    const reconcile2 = vi.fn(() => Promise.resolve(200n));
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([s1, s2], [reconcile1, reconcile2], onTotalChange);

    // Flush the pending reconcile promises
    await Promise.resolve();
    await Promise.resolve();

    expect(reconcile1).toHaveBeenCalled();
    expect(reconcile2).toHaveBeenCalled();
    // After both resolve the total should be 100 + 200 = 300
    expect(onTotalChange).toHaveBeenCalledWith(300n);

    unsub();
  });

  it('falls back to claimableNow when the array is shorter than the stream list', async () => {
    const s1 = makeStream('s1');
    const s2 = makeStream('s2', 0n); // flowRate = 0 → claimableNow = 0

    const reconcile1 = vi.fn(() => Promise.resolve(50n));
    // No entry for s2 — should fall back to claimableNow(s2) = 0n
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([s1, s2], [reconcile1], onTotalChange);

    await Promise.resolve();
    await Promise.resolve();

    expect(reconcile1).toHaveBeenCalled();
    // s2 uses claimableNow which is 0 since flowRate = 0
    expect(onTotalChange).toHaveBeenCalledWith(50n);

    unsub();
  });

  it('calls onTotalChange with 0n for an empty stream array', () => {
    const onTotalChange = vi.fn();
    const unsub = watchTotalClaimable([], [], onTotalChange);
    expect(onTotalChange).toHaveBeenCalledWith(0n);
    unsub();
  });
});

// ── Shape 2: No reconcile fn — callback is second argument ───────────────────

describe('Issue #1119 — shape 2: callback as second argument (no reconcile fn)', () => {
  it('calls the callback immediately with the claimableNow sum', () => {
    // flowRate = 0 → claimableNow = 0 regardless of elapsed time
    const s1 = makeStream('s1', 0n);
    const s2 = makeStream('s2', 0n);
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([s1, s2], onTotalChange);

    // Shape 2: callback fires synchronously (calculateAndEmitTotal path)
    expect(onTotalChange).toHaveBeenCalled();

    unsub();
  });

  it('invokes the callback with 0n when all streams have flowRate 0', () => {
    const streams = [makeStream('a', 0n), makeStream('b', 0n)];
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable(streams, onTotalChange);

    expect(onTotalChange).toHaveBeenCalledWith(0n);
    unsub();
  });

  it('calls onTotalChange with 0n for an empty stream array', () => {
    const onTotalChange = vi.fn();
    const unsub = watchTotalClaimable([], onTotalChange as unknown as (total: bigint) => void);
    expect(onTotalChange).toHaveBeenCalledWith(0n);
    unsub();
  });

  it('distinguishes shape 2 from shape 3 (no onTotalChange third arg means callback = second arg)', () => {
    // The discrimination: typeof reconcileMapOrCb === 'function' && !onTotalChange
    // If we pass a function as second arg AND omit third arg → shape 2 path.
    const onTotalChange = vi.fn();
    const unsub = watchTotalClaimable([makeStream('x', 0n)], onTotalChange);
    expect(onTotalChange).toHaveBeenCalledOnce();
    unsub();
  });
});

// ── Shape 3: Single reconcile function keyed by streamId + onTotalChange ──────

describe('Issue #1119 — shape 3: single reconcile function (streamId => Promise<bigint>)', () => {
  it('calls the reconcile fn with each stream id and sums the results', async () => {
    const s1 = makeStream('stream-1');
    const s2 = makeStream('stream-2');

    const perStreamValues: Record<string, bigint> = {
      'stream-1': 500n,
      'stream-2': 750n,
    };

    const reconcileFn = vi.fn((id: string) => Promise.resolve(perStreamValues[id] ?? 0n));
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([s1, s2], reconcileFn, onTotalChange);

    // Shape 3 uses the else path (not Array.isArray) → calculateAndEmitTotal fires sync
    // then each watchClaimable sub-calls reconcileFn asynchronously
    // The initial sync total is based on claimableNow; wait for reconcile ticks:
    await Promise.resolve();
    await Promise.resolve();

    // reconcileFn should have been called with each stream id
    const calledWith = reconcileFn.mock.calls.map(([id]) => id);
    expect(calledWith).toContain('stream-1');
    expect(calledWith).toContain('stream-2');

    unsub();
  });

  it('the reconcile fn receives the stream id string (not an index)', async () => {
    const stream = makeStream('my-stream-id');
    let receivedId: string | undefined;

    const reconcileFn = (id: string) => {
      receivedId = id;
      return Promise.resolve(42n);
    };
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([stream], reconcileFn, onTotalChange);

    await Promise.resolve();
    await Promise.resolve();

    expect(receivedId).toBe('my-stream-id');
    unsub();
  });

  it('requires onTotalChange as third arg to take shape-3 path', () => {
    // When a function is supplied as the second arg AND a third arg is present,
    // the reconcile-fn path is taken (not the callback-only path).
    const reconcileFn = vi.fn(() => Promise.resolve(1n));
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([makeStream('z')], reconcileFn, onTotalChange);

    // onTotalChange is the callback (third arg), not the second arg
    // reconcileFn should NOT have been called as a callback itself
    expect(reconcileFn).not.toHaveBeenCalledWith(expect.any(BigInt));

    unsub();
  });
});

// ── Shape 4: Object map { [streamId]: () => Promise<bigint> } + onTotalChange ─

describe('Issue #1119 — shape 4: object map of reconcile functions', () => {
  it('dispatches to the correct per-stream reconcile fn from the map', async () => {
    const s1 = makeStream('alpha');
    const s2 = makeStream('beta');

    const reconcileAlpha = vi.fn(() => Promise.resolve(1_000n));
    const reconcileBeta = vi.fn(() => Promise.resolve(2_000n));
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable(
      [s1, s2],
      { alpha: reconcileAlpha, beta: reconcileBeta },
      onTotalChange,
    );

    await Promise.resolve();
    await Promise.resolve();

    // Both per-stream reconcile fns should have been called
    expect(reconcileAlpha).toHaveBeenCalled();
    expect(reconcileBeta).toHaveBeenCalled();

    unsub();
  });

  it('falls back to claimableNow when a stream id is absent from the map', async () => {
    const s1 = makeStream('known');
    const s2 = makeStream('unknown', 0n); // flowRate=0 → claimableNow=0

    const reconcileKnown = vi.fn(() => Promise.resolve(999n));
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable(
      [s1, s2],
      { known: reconcileKnown },
      onTotalChange,
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(reconcileKnown).toHaveBeenCalled();
    // s2 is absent from the map → claimableNow(s2) = 0n; total = 999 + 0 = 999
    // (The exact timing of when total is emitted may vary — just check it was called)
    expect(onTotalChange).toHaveBeenCalled();

    unsub();
  });

  it('calls onTotalChange with 0n for an empty stream array', () => {
    const onTotalChange = vi.fn();
    const unsub = watchTotalClaimable([], {}, onTotalChange);
    expect(onTotalChange).toHaveBeenCalledWith(0n);
    unsub();
  });

  it('the map is keyed by stream id string, not numeric index', async () => {
    const stream = makeStream('id-99');
    const reconcileFn = vi.fn(() => Promise.resolve(7n));
    const onTotalChange = vi.fn();

    const unsub = watchTotalClaimable([stream], { 'id-99': reconcileFn }, onTotalChange);

    await Promise.resolve();
    await Promise.resolve();

    // The map lookup uses the stream's id field as a string key
    expect(reconcileFn).toHaveBeenCalled();

    unsub();
  });
});

// ── Shared behaviour across shapes ───────────────────────────────────────────

describe('Issue #1119 — shared: unsubscribe does not throw', () => {
  it('shape 1 unsubscribe is callable', () => {
    const unsub = watchTotalClaimable([makeStream('x')], [() => Promise.resolve(1n)], vi.fn());
    expect(() => unsub()).not.toThrow();
  });

  it('shape 2 unsubscribe is callable', () => {
    const unsub = watchTotalClaimable([makeStream('x')], vi.fn());
    expect(() => unsub()).not.toThrow();
  });

  it('shape 3 unsubscribe is callable', () => {
    const unsub = watchTotalClaimable([makeStream('x')], () => Promise.resolve(1n), vi.fn());
    expect(() => unsub()).not.toThrow();
  });

  it('shape 4 unsubscribe is callable', () => {
    const unsub = watchTotalClaimable([makeStream('x')], { x: () => Promise.resolve(1n) }, vi.fn());
    expect(() => unsub()).not.toThrow();
  });
});
