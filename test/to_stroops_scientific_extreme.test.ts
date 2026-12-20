import { describe, it, expect } from 'vitest';
import { toStroops } from '../src/utils.js';

describe('toStroops extreme scientific-notation expansion (#1157)', () => {
  it('expands large positive exponents requiring >20 trailing zeros into exact BigInt stroops', () => {
    // 1e30 * 10^7 = 10^37
    expect(toStroops('1e30')).toBe(10n ** 37n);
    // 2.5e25 * 10^7 = 25 * 10^31
    expect(toStroops('2.5e25')).toBe(25n * 10n ** 31n);
    // Negative large exponent
    expect(toStroops('-1.23e24')).toBe(-123n * 10n ** 29n);
    // Explicit + sign and uppercase E
    expect(toStroops('3.75E+28', 7)).toBe(375n * 10n ** 33n);
  });

  it('expands extreme negative exponents requiring >20 leading zeros without truncation loss', () => {
    // Under standard 7 decimals, 1e-30 rounds/truncates cleanly to 0n
    expect(toStroops('1e-30', 7, 'half-up')).toBe(0n);
    expect(toStroops('1e-30', 7, 'truncate')).toBe(0n);

    // With matching high precision (30 decimals), 1e-30 expands to exact 1n
    expect(toStroops('1e-30', 30)).toBe(1n);
    expect(toStroops('-1e-30', 30)).toBe(-1n);
    expect(toStroops('1.25e-25', 27)).toBe(125n);

    // Boundary rounding across >20 leading zeros
    expect(toStroops('5e-25', 24, 'half-up')).toBe(1n);
    expect(toStroops('5e-25', 24, 'truncate')).toBe(0n);
    expect(toStroops('4e-25', 24, 'half-up')).toBe(0n);
  });
});
