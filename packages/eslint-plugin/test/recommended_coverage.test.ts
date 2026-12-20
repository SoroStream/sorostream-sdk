import { describe, it, expect } from 'vitest';
import type { Linter } from 'eslint';
import plugin, { rules } from '../src/index.js';

/**
 * Legacy rules intentionally omitted from the recommended presets (see #763:
 * `no-withdraw-without-claimable-check` is superseded by the autofixable
 * `require-claimable-before-withdraw`). Every other exported rule MUST appear
 * in both `recommended` and `flat/recommended`.
 */
const INTENTIONALLY_EXCLUDED_RULES = new Set(['no-withdraw-without-claimable-check']);
const VALID_SEVERITIES = new Set<unknown>(['off', 'warn', 'error', 0, 1, 2]);

function extractSeverity(entry: Linter.RuleEntry | undefined): unknown {
  return Array.isArray(entry) ? entry[0] : entry;
}

describe('@sorostream/eslint-plugin recommended config completeness (issue #1057)', () => {
  const exportedRuleNames = Object.keys(rules);
  const legacyRecommended = plugin.configs?.recommended as Linter.LegacyConfig;
  const flatRecommended = plugin.configs?.['flat/recommended'] as Linter.Config;

  it('includes every non-legacy exported rule in both recommended and flat/recommended configs', () => {
    expect(exportedRuleNames.length).toBeGreaterThan(0);

    for (const [presetName, config] of [
      ['recommended', legacyRecommended],
      ['flat/recommended', flatRecommended],
    ] as const) {
      const configuredRules = config?.rules ?? {};

      for (const ruleName of exportedRuleNames) {
        if (INTENTIONALLY_EXCLUDED_RULES.has(ruleName)) continue;

        const fullName = `@sorostream/${ruleName}`;
        expect(
          fullName in configuredRules,
          `Rule "${ruleName}" is exported by the plugin but missing from ${presetName}`,
        ).toBe(true);
        expect(
          VALID_SEVERITIES.has(extractSeverity(configuredRules[fullName])),
          `Rule "${fullName}" in ${presetName} has invalid severity`,
        ).toBe(true);
      }
    }
  });

  it('does not reference any unknown or unexported rules in recommended presets', () => {
    const exportedSet = new Set(exportedRuleNames);

    for (const config of [legacyRecommended, flatRecommended]) {
      for (const fullName of Object.keys(config?.rules ?? {})) {
        expect(fullName.startsWith('@sorostream/')).toBe(true);
        const shortName = fullName.slice('@sorostream/'.length);
        expect(exportedSet.has(shortName)).toBe(true);
      }
    }
  });
});
