/**
 * Tests for issues #1124, #1125, #1126, #1127
 *
 * #1124 — aggregateStreamsByToken's claimedSoFar calculation for a stream
 *         with status other than Active (e.g. Completed).
 *
 * #1125 — toFiatDisplay's fiatAmount rounding when pricePerUnit is a very
 *         small fractional value (e.g. a low-value token near $0.0001),
 *         documenting the precision-loss behaviour.
 *
 * #1126 — calculateVestingSchedule's milestones array when cliffSeconds
 *         exactly equals totalSeconds (no milestone period remains).
 *
 * #1127 — isValidStellarAddress and isFederationAddress both returning false
 *         for the empty string.
 */

import { describe, it, expect } from 'vitest';
import {
  aggregateStreamsByToken,
  calculateVestingSchedule,
  isValidStellarAddress,
  isFederationAddress,
  toFiatDisplay,
  safeClaimable,
} from '../src/utils.js';
import type { Stream, PriceFeedAdapter } from '../src/types.js';

// ─────────────────────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeStream(overrides: Partial<Stream> & { status: Stream['status'] }): Stream {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: 'stream-1',
    sender: 'GSENDER000000000000000000000000000000000000000000000000000',
    recipient: 'GRECIPIENT00000000000000000000000000000000000000000000000',
    token: 'GTOKEN00000000000000000000000000000000000000000000000000000',
    deposit: 1_000_000_000n,
    flowRate: 10_000n,
    startTime: now - 200_000,
    endTime: now - 100_000,
    lastWithdrawTime: now - 200_000,
    autoRenew: false,
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1124 — aggregateStreamsByToken: claimedSoFar for Completed stream
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1124: aggregateStreamsByToken — claimedSoFar for a Completed stream', () => {
  it('claimable is 0n for a Completed stream', () => {
    const stream = makeStream({ status: 'Completed' });
    const [agg] = aggregateStreamsByToken([stream]);
    expect(agg!.claimable).toBe(0n);
  });

  it('claimedSoFar equals the full deposit when lastWithdrawTime equals endTime (fully withdrawn)', () => {
    // A fully-completed stream where the recipient has already withdrawn
    // everything: lastWithdrawTime === endTime so remaining = safeClaimable(rate, 0, deposit) = 0n,
    // and claimedSoFar = deposit - 0 = deposit.
    const deposit = 1_000_000_000n;
    const endTime = 1_700_100_000;
    const stream = makeStream({
      status: 'Completed',
      deposit,
      flowRate: 10_000n,
      startTime: 1_700_000_000,
      endTime,
      lastWithdrawTime: endTime, // fully claimed
    });

    const [agg] = aggregateStreamsByToken([stream]);
    expect(agg!.claimedSoFar).toBe(deposit);
  });

  it('claimedSoFar reflects partial prior withdrawals when lastWithdrawTime < endTime', () => {
    // Stream ended, but the recipient has not yet called withdraw after the
    // stream finished: lastWithdrawTime is before endTime, so there is still
    // an unclaimed portion that is reflected in remaining.
    const flowRate = 10_000n;
    const startTime = 1_700_000_000;
    const endTime = 1_700_100_000;
    const duration = endTime - startTime; // 100_000 s
    const deposit = flowRate * BigInt(duration); // exactly fills the stream

    // lastWithdrawTime halfway through — recipient withdrew the first half
    // but not the second half yet.
    const lastWithdrawTime = startTime + duration / 2;

    const stream = makeStream({
      status: 'Completed',
      deposit,
      flowRate,
      startTime,
      endTime,
      lastWithdrawTime,
    });

    // remaining = safeClaimable(flowRate, endTime - lastWithdrawTime, deposit)
    const remaining = safeClaimable(flowRate, BigInt(endTime - lastWithdrawTime), deposit);
    const expectedClaimedSoFar = deposit - remaining;

    const [agg] = aggregateStreamsByToken([stream]);
    expect(agg!.claimedSoFar).toBe(expectedClaimedSoFar);
    // Sanity: the expected value is strictly less than the full deposit
    // (there is still unclaimed value sitting in the completed stream).
    expect(expectedClaimedSoFar).toBeLessThan(deposit);
  });

  it('accumulates claimedSoFar correctly across multiple Completed streams for the same token', () => {
    const flowRate = 10_000n;
    const startTime = 1_700_000_000;
    const endTime = 1_700_100_000;
    const deposit = flowRate * BigInt(endTime - startTime);

    // Both streams fully completed and fully withdrawn.
    const streamA = makeStream({
      id: 'stream-A',
      status: 'Completed',
      deposit,
      flowRate,
      startTime,
      endTime,
      lastWithdrawTime: endTime,
    });
    const streamB = makeStream({
      id: 'stream-B',
      status: 'Completed',
      deposit,
      flowRate,
      startTime,
      endTime,
      lastWithdrawTime: endTime,
    });

    const [agg] = aggregateStreamsByToken([streamA, streamB]);
    expect(agg!.claimedSoFar).toBe(deposit * 2n);
    expect(agg!.streamCount).toBe(2);
    expect(agg!.claimable).toBe(0n);
  });

  it('mixes an Active and a Completed stream, keeping claimedSoFar independent of status', () => {
    const flowRate = 10_000n;
    const now = Math.floor(Date.now() / 1000);

    // Active stream: started 1000 s ago, ends 1000 s from now, no withdrawals yet.
    const activeDeposit = flowRate * 2000n;
    const active = makeStream({
      id: 'active',
      status: 'Active',
      deposit: activeDeposit,
      flowRate,
      startTime: now - 1000,
      endTime: now + 1000,
      lastWithdrawTime: now - 1000,
    });

    // Completed stream: fully withdrawn.
    const completedDeposit = 500_000_000n;
    const completedEnd = now - 1000;
    const completed = makeStream({
      id: 'completed',
      status: 'Completed',
      deposit: completedDeposit,
      flowRate,
      startTime: now - 2000,
      endTime: completedEnd,
      lastWithdrawTime: completedEnd,
    });

    const [agg] = aggregateStreamsByToken([active, completed]);

    // The active stream contributes claimedSoFar = 0 (no withdrawals yet,
    // remaining = safeClaimable(flowRate, endTime - lastWithdrawTime, deposit) = deposit,
    // so deposit - remaining = 0).
    const activeRemaining = safeClaimable(
      flowRate,
      BigInt(active.endTime - active.lastWithdrawTime),
      activeDeposit,
    );
    const activeClaimedSoFar =
      activeDeposit > activeRemaining ? activeDeposit - activeRemaining : 0n;

    // The completed+fully-withdrawn stream contributes the full deposit.
    expect(agg!.claimedSoFar).toBe(activeClaimedSoFar + completedDeposit);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1125 — toFiatDisplay: fiatAmount rounding for low-value tokens
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1125: toFiatDisplay — precision-loss for very small pricePerUnit', () => {
  /**
   * Builds a minimal PriceFeedAdapter stub that always returns `price`.
   */
  function makePriceFeed(price: number): PriceFeedAdapter {
    return {
      getPrice: async (_token: string, _currency: string) => price,
    };
  }

  it('rounds a $0.0003 value down to "0.00" (documents precision-loss behaviour)', async () => {
    // 1 unit of the token at $0.0003/unit → fiatValue = 0.0003 → toFixed(2) = "0.00"
    const stroops = 10_000_000n; // 1 token (7 decimals)
    const decimals = 7;
    const priceFeed = makePriceFeed(0.0003);
    const tokenAddress = 'GTOKEN';

    const result = await toFiatDisplay(stroops, decimals, priceFeed, tokenAddress);
    // The underlying value is $0.0003 (nonzero), but toFixed(2) rounds it to "0.00".
    expect(result.fiatAmount).toBe('0.00');
    // The tokenAmount field is unaffected by fiat rounding.
    expect(result.tokenAmount).toBe('1.0000000');
  });

  it('rounds $0.00049 down to "0.00"', async () => {
    // 1 token × $0.00049 → toFixed(2) = "0.00" (below the 0.005 rounding boundary)
    const result = await toFiatDisplay(10_000_000n, 7, makePriceFeed(0.00049), 'GTOKEN');
    expect(result.fiatAmount).toBe('0.00');
  });

  it('rounds $0.005 up to "0.01" (at the toFixed(2) boundary)', async () => {
    // 1 token × $0.005 → toFixed(2) rounds to "0.01"
    const result = await toFiatDisplay(10_000_000n, 7, makePriceFeed(0.005), 'GTOKEN');
    expect(result.fiatAmount).toBe('0.01');
  });

  it('a 1000-token position at $0.0001/token rounds to "0.10"', async () => {
    // 1000 tokens × $0.0001 = $0.10 → toFixed(2) = "0.10"
    const stroops = 10_000_000_000n; // 1000 tokens at 7 decimals
    const result = await toFiatDisplay(stroops, 7, makePriceFeed(0.0001), 'GTOKEN');
    expect(result.fiatAmount).toBe('0.10');
  });

  it('a normal-value token ($1.50/unit) is not affected by precision loss', async () => {
    // 1 token × $1.50 = $1.50 → toFixed(2) = "1.50"
    const result = await toFiatDisplay(10_000_000n, 7, makePriceFeed(1.5), 'GTOKEN');
    expect(result.fiatAmount).toBe('1.50');
  });

  it('passes the token address and display currency through to the price feed', async () => {
    let capturedToken = '';
    let capturedCurrency = '';
    const capturingFeed: PriceFeedAdapter = {
      getPrice: async (token, currency) => {
        capturedToken = token;
        capturedCurrency = currency;
        return 0.5;
      },
    };

    await toFiatDisplay(10_000_000n, 7, capturingFeed, 'MY_TOKEN', 'eur');
    expect(capturedToken).toBe('MY_TOKEN');
    expect(capturedCurrency).toBe('eur');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1126 — calculateVestingSchedule: cliffSeconds === totalSeconds
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1126: calculateVestingSchedule — cliffSeconds exactly equals totalSeconds', () => {
  function makeVestingStream(
    overrides: Partial<Stream> & {
      startTime: number;
      endTime: number;
      flowRate: bigint;
      deposit: bigint;
    },
  ): Stream {
    return {
      id: '0',
      sender: 'GSENDER',
      recipient: 'GRECIPIENT',
      token: 'GTOKEN',
      lastWithdrawTime: overrides.startTime,
      status: 'Active',
      autoRenew: false,
      ...overrides,
    };
  }

  it('returns an empty milestones array when cliffSeconds === totalSeconds', () => {
    // When the cliff fills the entire stream, cliffSecondsBig === totalSecondsBig:
    //   - The cliff-boundary milestone is not added (condition: cliffSecondsBig < totalSecondsBig)
    //   - Each percentage milestone time t = startTime + N% * totalSeconds equals cliffEndTime,
    //     so t > cliffEndTime is false for all of them and none are added.
    const startTime = 1_700_000_000;
    const duration = 86_400; // 1 day
    const flowRate = 100n;
    const deposit = flowRate * BigInt(duration);

    const stream = makeVestingStream({
      flowRate,
      startTime,
      endTime: startTime + duration,
      deposit,
    });

    const result = calculateVestingSchedule(stream, duration, startTime);

    expect(result.milestones).toHaveLength(0);
  });

  it('does not throw when cliffSeconds === totalSeconds', () => {
    const startTime = 1_700_000_000;
    const duration = 3600;
    const stream = makeVestingStream({
      flowRate: 1n,
      startTime,
      endTime: startTime + duration,
      deposit: BigInt(duration),
    });

    expect(() => calculateVestingSchedule(stream, duration, startTime)).not.toThrow();
  });

  it('reports correct totalAmount and cliffEndTime when cliffSeconds === totalSeconds', () => {
    const startTime = 1_700_000_000;
    const duration = 3600;
    const flowRate = 100n;
    const deposit = flowRate * BigInt(duration);

    const stream = makeVestingStream({
      flowRate,
      startTime,
      endTime: startTime + duration,
      deposit,
    });

    const result = calculateVestingSchedule(stream, duration, startTime);

    expect(result.totalAmount).toBe(deposit);
    expect(result.cliffEndTime).toBe(startTime + duration);
  });

  it('effectiveClaimable is 0n while inside the cliff (which covers the entire duration)', () => {
    const startTime = 1_700_000_000;
    const duration = 3600;
    const stream = makeVestingStream({
      flowRate: 100n,
      startTime,
      endTime: startTime + duration,
      deposit: 100n * BigInt(duration),
    });

    // Halfway through the stream — still inside the cliff.
    const result = calculateVestingSchedule(stream, duration, startTime + duration / 2);

    expect(result.inCliff).toBe(true);
    expect(result.effectiveClaimable).toBe(0n);
    expect(result.milestones).toHaveLength(0);
  });

  it('effectiveClaimable equals totalAmount at or after endTime when cliff === duration', () => {
    const startTime = 1_700_000_000;
    const duration = 3600;
    const flowRate = 100n;
    const deposit = flowRate * BigInt(duration);

    const stream = makeVestingStream({
      flowRate,
      startTime,
      endTime: startTime + duration,
      deposit,
    });

    // At exactly endTime (== cliffEndTime), the entire amount is vested.
    const atEnd = calculateVestingSchedule(stream, duration, startTime + duration);
    expect(atEnd.inCliff).toBe(false);
    expect(atEnd.effectiveClaimable).toBe(deposit);
    expect(atEnd.milestones).toHaveLength(0);
  });

  it('no milestone is added even for large durations when cliff fills the whole period', () => {
    // Guard against any off-by-one or BigInt promotion path that might
    // insert a milestone when totalSecondsBig is large.
    const startTime = 0;
    const duration = 100_000_000; // ~3.17 years
    const flowRate = 1n;
    const deposit = BigInt(duration);

    const stream = makeVestingStream({
      flowRate,
      startTime,
      endTime: startTime + duration,
      deposit,
    });

    const result = calculateVestingSchedule(stream, duration, startTime + duration / 2);
    expect(result.milestones).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Issue #1127 — isValidStellarAddress and isFederationAddress: empty string
// ─────────────────────────────────────────────────────────────────────────────

describe('Issue #1127: isValidStellarAddress and isFederationAddress — empty string', () => {
  describe('isValidStellarAddress', () => {
    it('returns false for the empty string', () => {
      expect(isValidStellarAddress('')).toBe(false);
    });

    it('returns false for whitespace-only strings', () => {
      expect(isValidStellarAddress(' ')).toBe(false);
      expect(isValidStellarAddress('   ')).toBe(false);
      expect(isValidStellarAddress('\t')).toBe(false);
    });

    it('returns true for a valid G-address', () => {
      // 55 uppercase base-32 characters after the leading 'G'
      expect(
        isValidStellarAddress('GABC2DEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV'),
      ).toBe(true);
    });

    it('returns true for a valid C-address (contract)', () => {
      expect(
        isValidStellarAddress('CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM'),
      ).toBe(true);
    });

    it('returns false for a one-character string', () => {
      expect(isValidStellarAddress('G')).toBe(false);
    });

    it('returns false for a string that is too short', () => {
      expect(isValidStellarAddress('GABC')).toBe(false);
    });

    it('returns false for an address starting with an invalid prefix', () => {
      // Must start with G or C
      expect(
        isValidStellarAddress('SABC2DEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV'),
      ).toBe(false);
    });
  });

  describe('isFederationAddress', () => {
    it('returns false for the empty string', () => {
      expect(isFederationAddress('')).toBe(false);
    });

    it('returns false for whitespace-only strings', () => {
      expect(isFederationAddress(' ')).toBe(false);
      expect(isFederationAddress('   ')).toBe(false);
    });

    it('returns true for a valid federation address', () => {
      expect(isFederationAddress('alice*stellar.org')).toBe(true);
    });

    it('returns false for a plain domain with no asterisk', () => {
      expect(isFederationAddress('stellar.org')).toBe(false);
    });

    it('returns false for a Stellar G-address', () => {
      expect(isFederationAddress('GABC2DEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV')).toBe(
        false,
      );
    });

    it('returns false for a string with only an asterisk', () => {
      expect(isFederationAddress('*')).toBe(false);
    });

    it('returns false for user* with no domain', () => {
      expect(isFederationAddress('user*')).toBe(false);
    });

    it('returns false for *domain.com with no user part', () => {
      expect(isFederationAddress('*domain.com')).toBe(false);
    });
  });
});
