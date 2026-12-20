import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rules } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const README_PATH = resolve(__dirname, '../README.md');

/** Mirrors GitHub's Markdown heading-to-anchor slugification. */
function githubHeadingSlug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');
}

function extractReadmeAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  for (const line of markdown.split(/\r?\n/)) {
    const match = /^#{1,6}\s+(.+)$/.exec(line);
    if (match) {
      anchors.add(githubHeadingSlug(match[1]));
    }
  }
  return anchors;
}

describe('@sorostream/eslint-plugin rule meta.docs.url validation (issue #1056)', () => {
  const readmeContent = readFileSync(README_PATH, 'utf8');
  const readmeAnchors = extractReadmeAnchors(readmeContent);

  it('exports a non-empty, valid meta.docs.url pointing to a resolvable README anchor for every rule', () => {
    const entries = Object.entries(rules);
    expect(entries.length).toBeGreaterThan(0);

    for (const [ruleName, rule] of entries) {
      const url = rule.meta?.docs?.url;
      expect(typeof url, `Rule "${ruleName}" is missing meta.docs.url`).toBe('string');
      expect(url!.trim().length, `Rule "${ruleName}" has an empty meta.docs.url`).toBeGreaterThan(
        0,
      );

      const parsed = new URL(url!);
      expect(parsed.protocol).toBe('https:');
      expect(parsed.pathname).toMatch(/\/packages\/eslint-plugin\/README\.md$/);

      const anchor = parsed.hash.replace(/^#/, '');
      expect(anchor, `Rule "${ruleName}" meta.docs.url must include a #anchor`).toBe(ruleName);
      expect(
        readmeAnchors.has(anchor),
        `Rule "${ruleName}" meta.docs.url anchor "#${anchor}" does not match any heading in packages/eslint-plugin/README.md`,
      ).toBe(true);
    }
  });
});
