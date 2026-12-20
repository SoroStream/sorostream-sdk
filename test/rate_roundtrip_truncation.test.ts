import { describe, it, expect } from 'vitest';
import { toRatePerSecond, fromRatePerSecond, toStroops, type RateUnit } from '../src/utils.js';

const UNIT_SECONDS: Record<RateUnit, bigint> = {
  second: 1n,
  minute: 60n,
  hour: 3_600n,
  day: 86_400n,
  week: 604_800n,
};

describe('toRatePerSecond / fromRatePerSecond round-trip vs truncation (#1158)', () => {
  it('are exact inverses when amount is evenly divisible by the unit second count', () => {
    for (const [unit, unitSeconds] of Object.entries(UNIT_SECONDS) as Array<[RateUnit, bigint]>) {
      const exactAmount = unitSeconds * 123n;
      const rate = toRatePerSecond(exactAmount, unit);
      expect(rate).toBe(123n);
      expect(fromRatePerSecond(rate, unit)).toBe(exactAmount);
    }
  });

  it('truncates the remainder on round-trip when amount is NOT evenly divisible by unit seconds', () => {
    const multiSecondUnits: RateUnit[] = ['minute', 'hour', 'day', 'week'];

    for (const unit of multiSecondUnits) {
      const unitSeconds = UNIT_SECONDS[unit];
      const remainder = unitSeconds - 1n;
      const nonDivisibleAmount = unitSeconds * 10n + remainder;

      const rate = toRatePerSecond(nonDivisibleAmount, unit);
      const roundTripped = fromRatePerSecond(rate, unit);

      expect(rate).toBe(10n);
      expect(roundTripped).toBe(nonDivisibleAmount - remainder);
      expect(roundTripped).toBeLessThan(nonDivisibleAmount);
    }

    // Real-world example: 10 USDC/day (100_000_000 stroops / 86_400s = 1157 remainder 35_200)
    const tenUsdc = toStroops('10');
    const dailyRoundTrip = fromRatePerSecond(toRatePerSecond(tenUsdc, 'day'), 'day');
    expect(dailyRoundTrip).toBe(tenUsdc - (tenUsdc % 86_400n));
    expect(dailyRoundTrip).toBeLessThan(tenUsdc);

    // Sub-unit positive amount truncates to 0n stroops/sec and 0n on round-trip
    expect(toRatePerSecond(59n, 'minute')).toBe(0n);
    expect(fromRatePerSecond(toRatePerSecond(59n, 'minute'), 'minute')).toBe(0n);
  });

  it('is always exact in the opposite direction: toRatePerSecond(fromRatePerSecond(r, unit), unit) === r', () => {
    for (const unit of Object.keys(UNIT_SECONDS) as RateUnit[]) {
      expect(toRatePerSecond(fromRatePerSecond(777n, unit), unit)).toBe(777n);
    }
  });
});
