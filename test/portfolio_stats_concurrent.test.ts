/**
 * Tests for issue #1117 — assert getPortfolioStats issues concurrent Promise.all calls.
 *
 * `getPortfolioStats` calls:
 *   const [sent, received] = await Promise.all([
 *     getStreamsBySender(address),
 *     getStreamsByRecipient(address),
 *   ]);
 *
 * This means both fetches must start before either one settles. These tests
 * verify that by tracking call order vs. resolution order using a shared log.
 *
 * Issue #1117.
 */

import { describe, it, expect, vi } from 'vitest';
import { getPortfolioStats } from '../src/portfolioAnalytics.js';
import type { Stream } from '../src/types.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeStream(overrides: Partial<Stream> = {}): Stream {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: 'stream-1',
    sender: 'GSENDER000000000000000000000000000000000000000000000000000',
    recipient: 'GRECIPIENT00000000000000000000000000000000000000000000000',
    token: 'CTOKEN000000000000000000000000000000000000000000000000000000',
    deposit: 1_000_000_000n,
    flowRate: 10_000n,
    startTime: now - 3600,
    endTime: now + 3600,
    lastWithdrawTime: now - 3600,
    status: 'Active',
    autoRenew: false,
    toJSON() {
      return {};
    },
    ...overrides,
  };
}

const TEST_ADDRESS = 'GTEST0000000000000000000000000000000000000000000000000000';

// ── Concurrency tests ─────────────────────────────────────────────────────────

describe('Issue #1117 — getPortfolioStats concurrent Promise.all calls', () => {
  it('calls both getStreamsBySender and getStreamsByRecipient before either resolves', async () => {
    const log: string[] = [];

    let resolveSender!: (streams: Stream[]) => void;
    let resolveRecipient!: (streams: Stream[]) => void;

    const getStreamsBySender = vi.fn((_address: string) => {
      log.push('sender:called');
      return new Promise<Stream[]>((resolve) => {
        resolveSender = (val) => {
          log.push('sender:resolved');
          resolve(val);
        };
      });
    });

    const getStreamsByRecipient = vi.fn((_address: string) => {
      log.push('recipient:called');
      return new Promise<Stream[]>((resolve) => {
        resolveRecipient = (val) => {
          log.push('recipient:resolved');
          resolve(val);
        };
      });
    });

    // Start the stats call but don't await yet
    const statsPromise = getPortfolioStats(TEST_ADDRESS, getStreamsBySender, getStreamsByRecipient);

    // Yield the microtask queue so the Promise.all internals can invoke both fns
    await Promise.resolve();

    // Both functions should have been called, but neither should have resolved yet
    expect(log).toContain('sender:called');
    expect(log).toContain('recipient:called');
    expect(log).not.toContain('sender:resolved');
    expect(log).not.toContain('recipient:resolved');

    // Now resolve both
    resolveSender([]);
    resolveRecipient([]);

    await statsPromise;

    expect(log).toContain('sender:resolved');
    expect(log).toContain('recipient:resolved');
  });

  it('both mock calls happen before either settles (order of calls vs resolutions)', async () => {
    const callOrder: string[] = [];
    const resolveOrder: string[] = [];

    let resolveSender!: (streams: Stream[]) => void;
    let resolveRecipient!: (streams: Stream[]) => void;

    const getStreamsBySender = vi.fn(() => {
      callOrder.push('sender');
      return new Promise<Stream[]>((resolve) => {
        resolveSender = (v) => {
          resolveOrder.push('sender');
          resolve(v);
        };
      });
    });

    const getStreamsByRecipient = vi.fn(() => {
      callOrder.push('recipient');
      return new Promise<Stream[]>((resolve) => {
        resolveRecipient = (v) => {
          resolveOrder.push('recipient');
          resolve(v);
        };
      });
    });

    const statsPromise = getPortfolioStats(TEST_ADDRESS, getStreamsBySender, getStreamsByRecipient);

    // Flush microtasks so Promise.all can start both fetches
    await Promise.resolve();

    // Both calls must have been made before we resolve either one
    expect(callOrder).toEqual(['sender', 'recipient']);
    expect(resolveOrder).toHaveLength(0);

    resolveSender([]);
    resolveRecipient([]);
    await statsPromise;

    // Both resolved
    expect(resolveOrder).toHaveLength(2);
    expect(resolveOrder).toContain('sender');
    expect(resolveOrder).toContain('recipient');
  });

  it('each mock receives the same address argument', async () => {
    const getStreamsBySender = vi.fn(async () => []);
    const getStreamsByRecipient = vi.fn(async () => []);

    await getPortfolioStats(TEST_ADDRESS, getStreamsBySender, getStreamsByRecipient);

    expect(getStreamsBySender).toHaveBeenCalledWith(TEST_ADDRESS);
    expect(getStreamsByRecipient).toHaveBeenCalledWith(TEST_ADDRESS);
  });
});

// ── Return-value shape tests ──────────────────────────────────────────────────

describe('Issue #1117 — getPortfolioStats return value shape', () => {
  it('returns zero counts and amounts when both fetches return empty arrays', async () => {
    const stats = await getPortfolioStats(
      TEST_ADDRESS,
      async () => [],
      async () => [],
    );

    expect(stats).toEqual({
      activeSentCount: 0,
      activeReceivedCount: 0,
      totalClaimable: 0n,
      totalMonthlyOutflow: 0n,
      totalMonthlyInflow: 0n,
    });
  });

  it('counts only non-cancelled, non-completed, non-expired streams as active', async () => {
    const now = Math.floor(Date.now() / 1000);
    const activeStream = makeStream({ id: 's1', status: 'Active', endTime: now + 3600 });
    const cancelledStream = makeStream({ id: 's2', status: 'Cancelled', endTime: now + 3600 });
    const completedStream = makeStream({ id: 's3', status: 'Completed', endTime: now + 3600 });
    const expiredStream = makeStream({ id: 's4', status: 'Active', endTime: now - 1 });

    const stats = await getPortfolioStats(
      TEST_ADDRESS,
      async () => [activeStream, cancelledStream, completedStream, expiredStream],
      async () => [],
    );

    // Only the active non-expired stream counts
    expect(stats.activeSentCount).toBe(1);
  });

  it('computes totalMonthlyOutflow from active sent stream flow rates', async () => {
    const now = Math.floor(Date.now() / 1000);
    const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;

    const sentStream = makeStream({
      id: 'sent-1',
      status: 'Active',
      flowRate: 100n,
      endTime: now + 7200,
    });

    const stats = await getPortfolioStats(
      TEST_ADDRESS,
      async () => [sentStream],
      async () => [],
    );

    expect(stats.totalMonthlyOutflow).toBe(100n * BigInt(SECONDS_PER_MONTH));
  });

  it('computes totalMonthlyInflow from active received stream flow rates', async () => {
    const now = Math.floor(Date.now() / 1000);
    const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;

    const receivedStream = makeStream({
      id: 'recv-1',
      status: 'Active',
      flowRate: 500n,
      endTime: now + 7200,
    });

    const stats = await getPortfolioStats(
      TEST_ADDRESS,
      async () => [],
      async () => [receivedStream],
    );

    expect(stats.totalMonthlyInflow).toBe(500n * BigInt(SECONDS_PER_MONTH));
    expect(stats.activeReceivedCount).toBe(1);
  });

  it('totalClaimable sums claimableNow across all active received streams', async () => {
    const now = Math.floor(Date.now() / 1000);
    // flowRate = 0 → claimableNow = 0 regardless of elapsed time, giving a deterministic value
    const r1 = makeStream({ id: 'r1', status: 'Active', flowRate: 0n, endTime: now + 3600 });
    const r2 = makeStream({ id: 'r2', status: 'Active', flowRate: 0n, endTime: now + 3600 });

    const stats = await getPortfolioStats(
      TEST_ADDRESS,
      async () => [],
      async () => [r1, r2],
    );

    expect(stats.totalClaimable).toBe(0n);
    expect(stats.activeReceivedCount).toBe(2);
  });

  it('handles multiple active sent and received streams correctly', async () => {
    const now = Math.floor(Date.now() / 1000);
    const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;

    const sent = [
      makeStream({ id: 'sent-a', status: 'Active', flowRate: 10n, endTime: now + 3600 }),
      makeStream({ id: 'sent-b', status: 'Active', flowRate: 20n, endTime: now + 3600 }),
    ];
    const received = [
      makeStream({ id: 'recv-a', status: 'Active', flowRate: 5n, endTime: now + 3600 }),
    ];

    const stats = await getPortfolioStats(
      TEST_ADDRESS,
      async () => sent,
      async () => received,
    );

    expect(stats.activeSentCount).toBe(2);
    expect(stats.activeReceivedCount).toBe(1);
    expect(stats.totalMonthlyOutflow).toBe(30n * BigInt(SECONDS_PER_MONTH));
    expect(stats.totalMonthlyInflow).toBe(5n * BigInt(SECONDS_PER_MONTH));
  });

  it('propagates rejection from getStreamsBySender', async () => {
    const err = new Error('RPC error');
    await expect(
      getPortfolioStats(
        TEST_ADDRESS,
        async () => {
          throw err;
        },
        async () => [],
      ),
    ).rejects.toThrow('RPC error');
  });

  it('propagates rejection from getStreamsByRecipient', async () => {
    const err = new Error('RPC timeout');
    await expect(
      getPortfolioStats(
        TEST_ADDRESS,
        async () => [],
        async () => {
          throw err;
        },
      ),
    ).rejects.toThrow('RPC timeout');
  });
});
