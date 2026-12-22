import { describe, it, expect } from 'vitest';
import { Linter, RuleTester, type Rule } from 'eslint';
import { rules } from '../src/index.js';
import { readReadme, ruleExamples, ruleSection } from './helpers/readme.js';

// Cross-checks the package README against the exported rules (#1055): every
// rule must be documented, and every documented ❌/✅ example must actually
// fail/pass that rule under RuleTester.

const languageOptions = { ecmaVersion: 2022, sourceType: 'module' } as const;
const ruleTester = new RuleTester({ languageOptions });
const readme = readReadme();

/** Lints `code` with only `rule` enabled. */
function lint(ruleName: string, rule: Rule.RuleModule, code: string): Linter.LintMessage[] {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(code, {
    languageOptions,
    plugins: { readme: { rules: { [ruleName]: rule } } },
    rules: { [`readme/${ruleName}`]: 'error' },
  });
}

/** Applies one pass of non-overlapping fixes, as RuleTester does for `output`. */
function applyFixes(code: string, messages: Linter.LintMessage[]): string {
  const fixes = messages
    .flatMap((message) => (message.fix ? [message.fix] : []))
    .sort((a, b) => a.range[0] - b.range[0] || a.range[1] - b.range[1]);

  let output = '';
  let cursor = 0;
  let lastEnd = -Infinity;
  for (const fix of fixes) {
    if (fix.range[0] <= lastEnd) continue;
    output += code.slice(cursor, fix.range[0]) + fix.text;
    cursor = fix.range[1];
    lastEnd = fix.range[1];
  }
  return output + code.slice(cursor);
}

describe('eslint-plugin README rule documentation (#1055)', () => {
  const ruleNames = Object.keys(rules) as (keyof typeof rules)[];

  it('documents every exported rule under "## Rules"', () => {
    const missing = ruleNames.filter((name) => ruleSection(readme, name) === undefined);
    expect(missing).toEqual([]);
  });

  it('only documents rules the package actually exports', () => {
    const rulesStart = readme.indexOf('\n## Rules');
    expect(rulesStart).toBeGreaterThan(-1);
    const documented = [...readme.slice(rulesStart).matchAll(/^### `([^`]+)`/gm)].map((m) => m[1]);
    expect(documented.sort()).toEqual([...ruleNames].sort());
  });

  describe.each(ruleNames)('%s', (ruleName) => {
    const rule = rules[ruleName] as Rule.RuleModule;
    const examples = ruleExamples(ruleSection(readme, ruleName) ?? '');
    const valid = examples.filter((example) => example.kind === 'valid');
    const invalid = examples.filter((example) => example.kind === 'invalid');

    it('has at least one passing (✅) and one failing (❌) example', () => {
      expect(valid.length).toBeGreaterThan(0);
      expect(invalid.length).toBeGreaterThan(0);
    });

    it('README examples behave as documented under RuleTester', () => {
      const invalidCases = invalid.map((example, index) => {
        const messages = lint(ruleName, rule, example.code);
        expect(messages.some((message) => message.fatal)).toBe(false);
        expect(messages.length).toBeGreaterThan(0);

        const output = applyFixes(example.code, messages);
        return {
          name: `README ❌ example #${index + 1}`,
          code: example.code,
          errors: messages.length,
          ...(output !== example.code ? { output } : {}),
        };
      });

      ruleTester.run(ruleName, rule, {
        valid: valid.map((example, index) => ({
          name: `README ✅ example #${index + 1}`,
          code: example.code,
        })),
        invalid: invalidCases,
      });
    });
  });
});
