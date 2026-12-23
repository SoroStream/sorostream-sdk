import { describe, it, expect } from 'vitest';
import type { Linter, Rule } from 'eslint';
import plugin, { rules } from '../src/index.js';

// A newly added rule must not be silently left out of the recommended presets
// (#1057). Deprecated rules (`meta.deprecated`) are the one intentional
// exception: they are superseded by another rule and stay out of the presets
// (see #763).

const PREFIX = '@sorostream/';

const activeRuleNames = Object.entries(rules)
  .filter(([, rule]) => !(rule as Rule.RuleModule).meta?.deprecated)
  .map(([name]) => name);

const deprecatedRuleNames = Object.entries(rules)
  .filter(([, rule]) => (rule as Rule.RuleModule).meta?.deprecated)
  .map(([name]) => name);

function isEnabled(entry: Linter.RuleEntry | undefined): boolean {
  if (entry === undefined) return false;
  const severity = Array.isArray(entry) ? entry[0] : entry;
  return severity !== 'off' && severity !== 0;
}

const configs = {
  recommended: plugin.configs?.recommended as Linter.LegacyConfig,
  'flat/recommended': plugin.configs?.['flat/recommended'] as Linter.Config,
};

describe.each(Object.entries(configs))('%s config (#1057)', (_name, config) => {
  const configRules = config.rules ?? {};

  it('enables every non-deprecated exported rule', () => {
    expect(activeRuleNames.length).toBeGreaterThan(0);
    const missing = activeRuleNames.filter((name) => !isEnabled(configRules[`${PREFIX}${name}`]));
    expect(missing).toEqual([]);
  });

  it('does not enable deprecated rules', () => {
    const enabled = deprecatedRuleNames.filter((name) => `${PREFIX}${name}` in configRules);
    expect(enabled).toEqual([]);
  });

  it('only references rules the plugin exports', () => {
    const unknown = Object.keys(configRules).filter(
      (key) => !key.startsWith(PREFIX) || !(key.slice(PREFIX.length) in rules),
    );
    expect(unknown).toEqual([]);
  });
});
