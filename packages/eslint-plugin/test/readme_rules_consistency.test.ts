import { describe, it, expect } from 'vitest';
import { RuleTester } from 'eslint';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rules } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const README_PATH = resolve(__dirname, '../README.md');

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: 'module' },
});

interface ReadmeRuleSection {
  ruleName: string;
  validSnippets: string[];
  invalidSnippets: string[];
}

function parseReadmeRuleSections(markdown: string): Map<string, ReadmeRuleSection> {
  const sections = new Map<string, ReadmeRuleSection>();
  const headingRegex = /^###\s+`([^`]+)`/gm;
  const matches = [...markdown.matchAll(headingRegex)];

  for (let i = 0; i < matches.length; i++) {
    const ruleName = matches[i][1];
    const start = matches[i].index! + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index! : markdown.length;
    const body = markdown.slice(start, end);

    const validSnippets: string[] = [];
    const invalidSnippets: string[] = [];

    const codeBlockRegex = /```js\r?\n([\s\S]*?)```/g;
    for (const blockMatch of body.matchAll(codeBlockRegex)) {
      const code = blockMatch[1];
      const chunks = code.split(/(?=^\/\/\s*[✅❌])/m).map((c) => c.trim());
      for (const chunk of chunks) {
        if (!chunk) continue;
        if (chunk.startsWith('// ✅')) {
          const snippet = chunk.replace(/^\/\/[^\n]*\n?/, '').trim();
          if (snippet) validSnippets.push(snippet);
        } else if (chunk.startsWith('// ❌')) {
          const snippet = chunk.replace(/^\/\/[^\n]*\n?/, '').trim();
          if (snippet) invalidSnippets.push(snippet);
        }
      }
    }

    sections.set(ruleName, { ruleName, validSnippets, invalidSnippets });
  }

  return sections;
}

describe('@sorostream/eslint-plugin README RuleTester consistency (issue #1055)', () => {
  const readme = readFileSync(README_PATH, 'utf8');
  const sections = parseReadmeRuleSections(readme);
  const exportedRuleNames = Object.keys(rules);

  it('documents every exported rule in packages/eslint-plugin/README.md with passing and failing examples', () => {
    expect(exportedRuleNames.length).toBeGreaterThanOrEqual(5);

    for (const ruleName of exportedRuleNames) {
      const section = sections.get(ruleName);
      expect(section, `Missing README section for rule "${ruleName}"`).toBeDefined();
      expect(
        section!.validSnippets.length,
        `Rule "${ruleName}" README section must include at least one valid example`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        section!.invalidSnippets.length,
        `Rule "${ruleName}" README section must include at least one invalid example`,
      ).toBeGreaterThanOrEqual(1);
    }
  });

  for (const [ruleName, rule] of Object.entries(rules)) {
    it(`verifies README valid and invalid code examples for "${ruleName}" via RuleTester`, () => {
      const section = sections.get(ruleName);
      expect(section).toBeDefined();

      ruleTester.run(ruleName, rule, {
        valid: section!.validSnippets.map((code) => ({ code })),
        invalid: section!.invalidSnippets.map((code) => {
          if (ruleName === 'require-claimable-before-withdraw') {
            if (code.includes('  await client.withdraw(streamId);')) {
              return {
                code,
                output: code.replace(
                  '  await client.withdraw(streamId);',
                  '  await client.getClaimable(streamId);\n  await client.withdraw(streamId);',
                ),
                errors: 1,
              };
            }
            if (code.includes('const run = async () => client.withdraw(streamId);')) {
              return {
                code,
                output: code.replace(
                  'const run = async () => client.withdraw(streamId);',
                  'const run = async () => await client.getClaimable(streamId); client.withdraw(streamId);',
                ),
                errors: 1,
              };
            }
          }
          return {
            code,
            errors: 1,
          };
        }),
      });
    });
  }
});
