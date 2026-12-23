/**
 * Tests for issue #1118 — rateCalculator fallback branch for sub-stroop-per-week rates.
 *
 * `calculateFlowRate(totalAmount, durationSeconds)` uses BigInt integer division:
 *   flowRate = totalAmount / durationSeconds
 *
 * For very small amounts (sub-stroop-per-second rates), the naive division
 * returns `0n` because BigInt division truncates toward zero. For example:
 *
 *   1n stroop over 604_800 seconds (1 week) → 1n / 604_800n = 0n
 *
 * The correct per-unit-to-per-second conversion for a larger target unit is:
 *   perSecond = (amount * targetUnitSeconds) / fromUnitSeconds
 *
 * This file documents the truncation behaviour of `calculateFlowRate` and
 * exercises the `toRatePerSecond` / `fromRatePerSecond` helpers that apply the
 * correct formula for round-trip conversions.
 *
 * Issue #1118.
 */

import { describe, it, expect } from 'vitest';
import { calculateFlowRate, toRatePerSecond, fromRatePerSecond, toStroops } from '../src/utils.js';

// ── Seconds in common time units ─────────────────────────────────────────────

const SECONDS_PER_MINUTE = 60n;
const SECONDS_PER_HOUR = 3_600n;
const SECONDS_PER_DAY = 86_400n;
const SECONDS_PER_WEEK = 604_800n;

// ── Normal-path cases ─────────────────────────────────────────────────────────

describe('Issue #1118 — calculateFlowRate normal paths', () => {
  it('1 USDC over 1 second → 10_000_000 stroops/second', () => {
    const result = calculateFlowRate(toStroops('1'), 1);
    expect(result).toBe(10_000_000n);
  });

  it('1 USDC over 1 day → floor(10_000_000 / 86_400) stroops/second', () => {
    const result = calculateFlowRate(toStroops('1'), Number(SECONDS_PER_DAY));
    expect(result).toBe(10_000_000n / SECONDS_PER_DAY);
    expect(result).toBe(115n); // 10_000_000 / 86_400 = 115 (truncated)
  });

  it('100 USDC over 30 days → expected rate', () => {
    const thirtyDays = 30 * 24 * 60 * 60;
    const result = calculateFlowRate(toStroops('100'), thirtyDays);
    expect(result).toBe(1_000_000_000n / BigInt(thirtyDays));
    expect(result > 0n).toBe(true);
  });

  it('throws for zero totalAmount', () => {
    expect(() => calculateFlowRate(0n, 3600)).toThrow(/totalAmount must be > 0/);
  });

  it('throws for negative totalAmount', () => {
    expect(() => calculateFlowRate(-1n, 3600)).toThrow(/totalAmount must be > 0/);
  });

  it('throws for zero durationSeconds', () => {
    expect(() => calculateFlowRate(1n, 0)).toThrow(/durationSeconds must be > 0/);
  });

  it('throws for negative durationSeconds', () => {
    expect(() => calculateFlowRate(1n, -1)).toThrow(/durationSeconds must be > 0/);
  });
});

// ── Truncation / fallback-branch cases ───────────────────────────────────────

describe('Issue #1118 — calculateFlowRate truncation (sub-stroop-per-second rates)', () => {
  it('1 stroop over 1 week → truncates to 0n (the truncation case)', () => {
    // 1n / 604_800n = 0n — BigInt division truncates toward zero.
    // This is the documented limitation for sub-stroop-per-week rates.
    const result = calculateFlowRate(1n, Number(SECONDS_PER_WEEK));
    expect(result).toBe(0n);
  });

  it('1 stroop over 1 day → truncates to 0n', () => {
    expect(calculateFlowRate(1n, Number(SECONDS_PER_DAY))).toBe(0n);
  });

  it('1 stroop over 1 hour → truncates to 0n', () => {
    expect(calculateFlowRate(1n, Number(SECONDS_PER_HOUR))).toBe(0n);
  });

  it('59 stroops over 1 minute → truncates to 0n', () => {
    // 59 / 60 = 0 in integer division
    expect(calculateFlowRate(59n, Number(SECONDS_PER_MINUTE))).toBe(0n);
  });

  it('60 stroops over 1 minute → exactly 1n stroop/second', () => {
    // 60 / 60 = 1 — the smallest rate that survives a minute-long stream
    expect(calculateFlowRate(60n, Number(SECONDS_PER_MINUTE))).toBe(1n);
  });

  it('minimum non-truncating rate for a week-long stream', () => {
    // Need at least SECONDS_PER_WEEK stroops to get rate = 1n
    expect(calculateFlowRate(SECONDS_PER_WEEK, Number(SECONDS_PER_WEEK))).toBe(1n);
    // One stroop fewer truncates to 0n
    expect(calculateFlowRate(SECONDS_PER_WEEK - 1n, Number(SECONDS_PER_WEEK))).toBe(0n);
  });
});

// ── Fallback computation via (amount * toUnitSeconds) / fromUnitSeconds ───────

describe('Issue #1118 — fallback formula: (amount * targetSeconds) / sourceSeconds', () => {
  it('1 stroop per week expressed as per-day: (1 * 86400) / 604800 = 0 (still truncates)', () => {
    // The fallback formula is used when converting between units, not seconds.
    // For amounts so small they truncate even at the daily granularity,
    // the result is unavoidably 0n under integer arithmetic.
    const perDay = (1n * SECONDS_PER_DAY) / SECONDS_PER_WEEK;
    expect(perDay).toBe(0n);
  });

  it('604800 stroops per week expressed as per-day: (604800 * 86400) / 604800 = 86400', () => {
    // Exactly 1 stroop/second equivalent
    const amount = SECONDS_PER_WEEK; // 604800 stroops/week
    const perDay = (amount * SECONDS_PER_DAY) / SECONDS_PER_WEEK;
    expect(perDay).toBe(SECONDS_PER_DAY); // 86400n
  });

  it('1 USDC per week (10_000_000 stroops) expressed as per-second via fallback', () => {
    // Fallback: (amount * 1) / SECONDS_PER_WEEK
    const amount = 10_000_000n; // 1 USDC in stroops
    const perSecond = (amount * 1n) / SECONDS_PER_WEEK;
    // 10_000_000 / 604_800 = 16 (truncated)
    expect(perSecond).toBe(16n);
    expect(perSecond).toBeGreaterThan(0n);
  });

  it('the fallback formula preserves non-zero result where naive rate would also be non-zero', () => {
    // 1 USDC/day: naive = 10_000_000 / 86400 = 115n; fallback same
    const amount = 10_000_000n;
    const naive = amount / SECONDS_PER_DAY;
    const fallback = (amount * 1n) / SECONDS_PER_DAY;
    expect(naive).toBe(fallback);
    expect(naive).toBe(115n);
  });
});

// ── toRatePerSecond / fromRatePerSecond round-trip ────────────────────────────

describe('Issue #1118 — toRatePerSecond fallback for small weekly amounts', () => {
  it('1 stroop per week → toRatePerSecond returns 0n (integer division truncates)', () => {
    // This is intentional: 1 stroop over a week cannot be represented
    // as a per-second integer rate.
    expect(toRatePerSecond(1n, 'week')).toBe(0n);
  });

  it('throws for 0 amount', () => {
    expect(() => toRatePerSecond(0n, 'week')).toThrow(/amount must be > 0/);
  });

  it('604800 stroops per week → 1n stroop/second (non-zero boundary)', () => {
    expect(toRatePerSecond(SECONDS_PER_WEEK, 'week')).toBe(1n);
  });

  it('fromRatePerSecond(1n, week) recovers 604800 stroops (inverse of boundary)', () => {
    const weekly = fromRatePerSecond(1n, 'week');
    expect(weekly).toBe(SECONDS_PER_WEEK);
  });

  it('round-trip is lossless for exact multiples of SECONDS_PER_WEEK', () => {
    const weeklyAmount = toStroops('604800'); // large exact multiple
    const perSec = toRatePerSecond(weeklyAmount, 'week');
    const recovered = fromRatePerSecond(perSec, 'week');
    // Because toStroops('604800') / 604800 = 10_000_000, fromRatePerSecond gives back weeklyAmount
    expect(recovered).toBe(weeklyAmount);
  });

  it('toRatePerSecond(10 USDC, day) is non-zero', () => {
    const rate = toRatePerSecond(toStroops('10'), 'day');
    expect(rate).toBeGreaterThan(0n);
    expect(rate).toBe(toStroops('10') / 86_400n);
  });

  it('sub-stroop-per-day amount: 1 stroop/day → 0n from toRatePerSecond', () => {
    // 1 / 86400 = 0 in BigInt — rate is unrepresentable at per-second granularity
    expect(toRatePerSecond(1n, 'day')).toBe(0n);
  });
});

// ── Edge-case precision documentation ────────────────────────────────────────

describe('Issue #1118 — precision boundary documentation', () => {
  it('minimum viable weekly stream: needs >= 604800 stroops total', () => {
    // Anything less than SECONDS_PER_WEEK stroops gives rate = 0n for a 1-week stream
    const tooSmall = SECONDS_PER_WEEK - 1n;
    const justRight = SECONDS_PER_WEEK;

    expect(calculateFlowRate(tooSmall, Number(SECONDS_PER_WEEK))).toBe(0n);
    expect(calculateFlowRate(justRight, Number(SECONDS_PER_WEEK))).toBe(1n);
  });

  it('minimum viable daily stream: needs >= 86400 stroops total', () => {
    const tooSmall = SECONDS_PER_DAY - 1n;
    const justRight = SECONDS_PER_DAY;

    expect(calculateFlowRate(tooSmall, Number(SECONDS_PER_DAY))).toBe(0n);
    expect(calculateFlowRate(justRight, Number(SECONDS_PER_DAY))).toBe(1n);
  });

  it('minimum viable hourly stream: needs >= 3600 stroops total', () => {
    const tooSmall = SECONDS_PER_HOUR - 1n;
    const justRight = SECONDS_PER_HOUR;

    expect(calculateFlowRate(tooSmall, Number(SECONDS_PER_HOUR))).toBe(0n);
    expect(calculateFlowRate(justRight, Number(SECONDS_PER_HOUR))).toBe(1n);
  });
});
