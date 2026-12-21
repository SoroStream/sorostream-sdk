import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const README_PATH = resolve(__dirname, '../../README.md');

/** Canonical URL prefix every rule's `meta.docs.url` must use. */
export const README_URL =
  'https://github.com/SoroStream/sorostream-sdk/blob/main/packages/eslint-plugin/README.md';

export function readReadme(): string {
  return readFileSync(README_PATH, 'utf8');
}

/** Removes fenced code blocks so `#` lines inside them aren't read as headings. */
function stripFencedCode(markdown: string): string {
  return markdown.replace(/^```[\s\S]*?^```/gm, '');
}

/**
 * Computes the anchor GitHub generates for a heading: lowercase, drop
 * punctuation (backticks, parentheses, etc.) except `-` and `_`, then turn
 * each space into `-`.
 */
export function githubSlug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/** Every heading anchor GitHub would render for the given markdown. */
export function headingAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const counts = new Map<string, number>();
  for (const match of stripFencedCode(markdown).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = githubSlug(match[1]!);
    const seen = counts.get(base) ?? 0;
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
    counts.set(base, seen + 1);
  }
  return anchors;
}

export interface ReadmeExample {
  kind: 'valid' | 'invalid';
  code: string;
}

/**
 * Returns the body of the `### \`<ruleName>\`` section under `## Rules`
 * (up to the next `##`/`###` heading), or undefined when it's missing.
 */
export function ruleSection(markdown: string, ruleName: string): string | undefined {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.trim() === `### \`${ruleName}\``);
  if (start === -1) return undefined;

  const body: string[] = [];
  let inFence = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('```')) inFence = !inFence;
    if (!inFence && /^#{2,3}\s/.test(line)) break;
    body.push(line);
  }
  return body.join('\n');
}

/**
 * Extracts the `// ❌` (invalid) and `// ✅` (valid) examples from a rule
 * section's ```js blocks. Each marker comment starts a new example that runs
 * until the next marker or the end of the block; blocks without markers
 * (e.g. option snippets) are ignored.
 */
export function ruleExamples(section: string): ReadmeExample[] {
  const examples: ReadmeExample[] = [];
  for (const block of section.matchAll(/^```(?:js|javascript)\n([\s\S]*?)^```/gm)) {
    let current: ReadmeExample | undefined;
    for (const line of block[1]!.split('\n')) {
      const marker = /^\s*\/\/\s*(❌|✅)/u.exec(line);
      if (marker) {
        if (current) examples.push(current);
        current = { kind: marker[1] === '❌' ? 'invalid' : 'valid', code: '' };
      }
      if (current) current.code += `${line}\n`;
    }
    if (current) examples.push(current);
  }
  return examples.map((example) => ({ ...example, code: example.code.trimEnd() + '\n' }));
}
