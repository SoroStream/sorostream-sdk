import { describe, it, expect } from 'vitest';
import type { Linter, Rule } from 'eslint';
import plugin, { rules } from '../src/index.js';
import { headingAnchors, readReadme } from './helpers/readme.js';

describe('@sorostream/eslint-plugin configs (#763, #1154)', () => {
  it('exports the deprecated rule in plugin.rules with replacement metadata while keeping it unrecommended', () => {
    const deprecatedRule = rules['no-withdraw-without-claimable-check'] as Rule.RuleModule;
    const replacementRule = rules['require-claimable-before-withdraw'] as Rule.RuleModule;

    expect(plugin.rules?.['no-withdraw-without-claimable-check']).toBe(deprecatedRule);
    expect(plugin.rules?.['require-claimable-before-withdraw']).toBe(replacementRule);
    expect(deprecatedRule.meta?.deprecated).toBe(true);
    expect(deprecatedRule.meta?.replacedBy).toEqual(['require-claimable-before-withdraw']);
    expect(deprecatedRule.meta?.docs?.recommended).toBe(false);
    expect(replacementRule.meta?.deprecated).toBeFalsy();
  });

  it('intentionally omits deprecated no-withdraw-without-claimable-check from recommendedRules in both presets', () => {
    const legacyRecommended = plugin.configs?.recommended as Linter.LegacyConfig;
    const flatRecommended = plugin.configs?.['flat/recommended'] as Linter.Config;

    expect(legacyRecommended.rules).toBe(flatRecommended.rules);

    for (const config of [legacyRecommended, flatRecommended]) {
      const configRules = config.rules ?? {};
      const hasLegacy = Object.prototype.hasOwnProperty.call(
        configRules,
        '@sorostream/no-withdraw-without-claimable-check',
      );
      const replacementSeverity = configRules['@sorostream/require-claimable-before-withdraw'];

      expect(hasLegacy).toBe(false);
      expect(replacementSeverity).toBe('warn');
    }
  });

  it('cross-references the deprecation in the README manual rule configuration section', () => {
    const readme = readReadme();
    const anchors = headingAnchors(readme);
    const usageStart = readme.indexOf('## Usage');
    const rulesStart = readme.indexOf('## Rules');

    expect(usageStart).toBeGreaterThan(-1);
    expect(rulesStart).toBeGreaterThan(usageStart);

    const usageSection = readme.slice(usageStart, rulesStart);
    expect(usageSection).toContain('To configure rules individually:');
    expect(usageSection).toContain('(#no-withdraw-without-claimable-check)');
    expect(usageSection).toContain('(#require-claimable-before-withdraw)');
    expect(anchors.has('no-withdraw-without-claimable-check')).toBe(true);
    expect(anchors.has('require-claimable-before-withdraw')).toBe(true);
  });
});
