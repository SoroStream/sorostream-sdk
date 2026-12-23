import { describe, it, expect } from 'vitest';
import type { Rule } from 'eslint';
import { rules } from '../src/index.js';
import { README_URL, headingAnchors, readReadme } from './helpers/readme.js';

// Every rule must expose `meta.docs.url` so IDE integrations can link to its
// docs, and that link must land on a real section of the package README
// (#1056).

const anchors = headingAnchors(readReadme());

describe.each(Object.entries(rules))('%s meta.docs.url (#1056)', (ruleName, rule) => {
  const url = (rule as Rule.RuleModule).meta?.docs?.url;

  it('is present and non-empty', () => {
    expect(typeof url).toBe('string');
    expect(url!.trim()).not.toBe('');
  });

  it("points at the package README's section for this rule", () => {
    const parsed = new URL(url!);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(README_URL);
    expect(parsed.hash).toBe(`#${ruleName}`);
  });

  it('resolves to an existing heading anchor in the README', () => {
    const anchor = new URL(url!).hash.slice(1);
    expect(anchors.has(anchor)).toBe(true);
  });
});
