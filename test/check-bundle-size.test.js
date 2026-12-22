import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  evaluateRatioGuard,
  CORE_MUST_BE_SMALLER_THAN_INDEX_RATIO,
} = require('../scripts/check-bundle-size.js');

describe('evaluateRatioGuard', () => {
  // -------------------------------------------------------------------------
  // Silent-skip behaviour: missing entry points
  // -------------------------------------------------------------------------

  it('returns null (skips silently) when both entries are absent', () => {
    expect(evaluateRatioGuard({})).toBeNull();
  });

  it('returns null when only core.mjs is absent', () => {
    // index.mjs bundled fine; core.mjs did not — ratio cannot be computed
    expect(evaluateRatioGuard({ 'index.mjs': 20 })).toBeNull();
  });

  it('returns null when only index.mjs is absent', () => {
    // core.mjs bundled fine; index.mjs did not — ratio cannot be computed
    expect(evaluateRatioGuard({ 'core.mjs': 15 })).toBeNull();
  });

  it('returns null regardless of other entry-point sizes being present', () => {
    // wallets.mjs, batch.mjs etc. are present but neither required key is
    expect(
      evaluateRatioGuard({ 'wallets.mjs': 5, 'batch.mjs': 3 }),
    ).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Ratio evaluation when both entries are present
  // -------------------------------------------------------------------------

  it('reports ok=true when core is well below the index size', () => {
    // ratio = 10 / 25 = 0.4 — well under the 0.9 ceiling
    const result = evaluateRatioGuard({ 'core.mjs': 10, 'index.mjs': 25 });
    expect(result).not.toBeNull();
    expect(result.ok).toBe(true);
    expect(result.ratio).toBeCloseTo(0.4);
  });

  it('reports ok=true when ratio equals the threshold exactly', () => {
    // ratio = 0.9 / 1.0 = 0.9 — exactly at the limit, must pass
    const result = evaluateRatioGuard({ 'core.mjs': 0.9, 'index.mjs': 1.0 });
    expect(result).not.toBeNull();
    expect(result.ok).toBe(true);
    expect(result.ratio).toBeCloseTo(CORE_MUST_BE_SMALLER_THAN_INDEX_RATIO);
  });

  it('reports ok=false when core is too close in size to index', () => {
    // ratio = 0.95 — above the 0.9 ceiling
    const result = evaluateRatioGuard({ 'core.mjs': 19, 'index.mjs': 20 });
    expect(result).not.toBeNull();
    expect(result.ok).toBe(false);
    expect(result.ratio).toBeCloseTo(0.95);
  });

  it('reports ok=false when core equals index (ratio = 1.0)', () => {
    const result = evaluateRatioGuard({ 'core.mjs': 20, 'index.mjs': 20 });
    expect(result).not.toBeNull();
    expect(result.ok).toBe(false);
    expect(result.ratio).toBeCloseTo(1.0);
  });

  it('exports CORE_MUST_BE_SMALLER_THAN_INDEX_RATIO as 0.9', () => {
    expect(CORE_MUST_BE_SMALLER_THAN_INDEX_RATIO).toBe(0.9);
  });
});
