import { describe, it, expect } from 'vitest';
import type { Linter, Rule } from 'eslint';
import plugin, { rules as exportedRules } from '../src/index.js';

describe('@sorostream/eslint-plugin configs (#763, #1154)', () => {
  it('does not enable both duplicate withdraw/claimable rules in recommended configs', () => {
    const legacyRecommended = plugin.configs?.recommended as Linter.LegacyConfig;
    const flatRecommended = plugin.configs?.['flat/recommended'] as Linter.Config;

    for (const config of [legacyRecommended, flatRecommended]) {
      const rules = config.rules ?? {};
      const hasLegacy = '@sorostream/no-withdraw-without-claimable-check' in rules;
      const hasFixable = '@sorostream/require-claimable-before-withdraw' in rules;

      expect(hasFixable).toBe(true);
      expect(hasLegacy).toBe(false);
    }
  });

  it('intentionally omits deprecated rules (no-withdraw-without-claimable-check) from recommendedRules while keeping them exported for backwards compatibility', () => {
    const legacyRule = exportedRules['no-withdraw-without-claimable-check'] as Rule.RuleModule;
    const replacementRule = exportedRules['require-claimable-before-withdraw'] as Rule.RuleModule;

    expect(legacyRule).toBeDefined();
    expect(legacyRule.meta?.deprecated).toBeTruthy();
    expect(legacyRule.meta?.docs?.recommended).toBe(false);
    expect(replacementRule).toBeDefined();
    expect(replacementRule.meta?.deprecated).toBeFalsy();

    const legacyRecommended = plugin.configs?.recommended as Linter.LegacyConfig;
    const flatRecommended = plugin.configs?.['flat/recommended'] as Linter.Config;

    for (const config of [legacyRecommended, flatRecommended]) {
      const configuredRuleNames = Object.keys(config.rules ?? {});

      // Every non-deprecated exported rule must be present in recommended configs,
      // and every deprecated rule must be intentionally omitted.
      for (const [ruleName, ruleModule] of Object.entries(exportedRules)) {
        const qualified = `@sorostream/${ruleName}`;
        if ((ruleModule as Rule.RuleModule).meta?.deprecated) {
          expect(configuredRuleNames).not.toContain(qualified);
        } else {
          expect(configuredRuleNames).toContain(qualified);
        }
      }
    }
  });
});
