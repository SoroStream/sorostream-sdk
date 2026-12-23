/**
 * Tests for check-changelog-format.js focusing on richer version-section
 * content: multi-paragraph entries, nested/indented list items, blank lines,
 * and sub-headings (### Breaking Changes etc.) that may appear inside a
 * version section.
 *
 * The validator only inspects lines starting with `###` or `- `; every other
 * line (paragraph prose, blank lines, indented continuation lines) is a
 * no-op and must not produce a false positive.
 */
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  validateChangelogLine,
  collectChangelogValidationErrors,
} = require('../scripts/check-changelog-format.js');

// ---------------------------------------------------------------------------
// validateChangelogLine — single-line contract
// ---------------------------------------------------------------------------

describe('validateChangelogLine — prose and blank lines', () => {
  it('accepts an empty string', () => {
    expect(validateChangelogLine('')).toBeNull();
  });

  it('accepts a blank line (spaces only)', () => {
    expect(validateChangelogLine('   ')).toBeNull();
  });

  it('accepts a plain paragraph sentence', () => {
    expect(
      validateChangelogLine('This release improves performance across the board.'),
    ).toBeNull();
  });

  it('accepts a second paragraph sentence that does not start with - or ###', () => {
    expect(
      validateChangelogLine('See the migration guide for details.'),
    ).toBeNull();
  });
});

describe('validateChangelogLine — nested / indented list items', () => {
  it('accepts a two-space-indented continuation line', () => {
    // Indented continuation of the previous bullet — not parsed as a top-level entry
    expect(validateChangelogLine('  Continuation of the previous bullet.')).toBeNull();
  });

  it('accepts a four-space-indented sub-bullet', () => {
    expect(validateChangelogLine('    - nested item that carries no PR ref')).toBeNull();
  });

  it('accepts a tab-indented sub-bullet', () => {
    expect(validateChangelogLine('\t- another nested item')).toBeNull();
  });

  it('requires a PR ref only on top-level bullets (starting with exactly "- ")', () => {
    // Top-level bullet without PR ref must fail
    expect(validateChangelogLine('- missing pr ref')).toContain('Expected changelog entries');
    // Indented bullet is not a top-level entry — no PR ref required
    expect(validateChangelogLine('  - no pr ref needed here')).toBeNull();
  });
});

describe('validateChangelogLine — sub-headings inside a version section', () => {
  // All Keep-a-Changelog categories must pass
  const validCategories = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
  for (const cat of validCategories) {
    it(`accepts ### ${cat}`, () => {
      expect(validateChangelogLine(`### ${cat}`)).toBeNull();
    });
  }

  it('rejects ### Breaking Changes as an unexpected sub-heading', () => {
    // "Breaking Changes" is not in the allowed set
    expect(validateChangelogLine('### Breaking Changes')).toContain(
      'Unexpected changelog category',
    );
  });

  it('rejects ### Notes as an unexpected sub-heading', () => {
    expect(validateChangelogLine('### Notes')).toContain('Unexpected changelog category');
  });

  it('does not misinterpret ## (version heading) as a category', () => {
    // ## headings are not `### ` lines — validator ignores them
    expect(validateChangelogLine('## [1.2.0] - 2026-01-01')).toBeNull();
  });

  it('does not misinterpret # (top-level heading) as a category', () => {
    expect(validateChangelogLine('# Changelog')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// collectChangelogValidationErrors — diff context
// ---------------------------------------------------------------------------

describe('collectChangelogValidationErrors — complex version-section diff', () => {
  it('passes a diff containing multiple paragraphs, blank lines, and valid entries', () => {
    const diff = [
      'diff --git a/CHANGELOG.md b/CHANGELOG.md',
      '+++ b/CHANGELOG.md',
      '+## [2.0.0] - 2026-12-01',
      '+',
      '+### Added',
      '+- Add streaming deserialization entry point (#708)',
      '+',
      '+This release ships the new batch API.',
      '+',
      '+See the migration guide for details.',
      '+',
      '+### Fixed',
      '+- Fix ScValCache returning mutable instances (#985)',
    ].join('\n');

    expect(collectChangelogValidationErrors(diff)).toHaveLength(0);
  });

  it('passes a diff with nested list items under a valid entry', () => {
    const diff = [
      '+++ b/CHANGELOG.md',
      '+### Added',
      '+- Add multi-network support (#515)',
      '+  - Fans read operations across all configured networks',
      '+  - Exports MultiNetworkClient and error types',
    ].join('\n');

    expect(collectChangelogValidationErrors(diff)).toHaveLength(0);
  });

  it('catches an invalid top-level sub-heading mixed into otherwise valid content', () => {
    const diff = [
      '+++ b/CHANGELOG.md',
      '+### Added',
      '+- Add something (#100)',
      '+### Breaking Changes',
      '+- Remove old API (#101)',
    ].join('\n');

    const errors = collectChangelogValidationErrors(diff);
    // "Breaking Changes" is invalid; "Remove old API" has a PR ref so it passes
    expect(errors).toHaveLength(1);
    expect(errors[0].line).toBe('### Breaking Changes');
    expect(errors[0].error).toContain('Unexpected changelog category');
  });

  it('catches an entry missing a PR ref even when surrounded by rich content', () => {
    const diff = [
      '+++ b/CHANGELOG.md',
      '+### Fixed',
      '+',
      '+This paragraph describes the context.',
      '+',
      '+- Fix something important but forgot the PR ref',
      '+',
      '+More closing notes.',
    ].join('\n');

    const errors = collectChangelogValidationErrors(diff);
    expect(errors).toHaveLength(1);
    expect(errors[0].error).toContain('Expected changelog entries');
  });

  it('does not flag indented sub-bullets that lack a PR ref', () => {
    const diff = [
      '+++ b/CHANGELOG.md',
      '+### Changed',
      '+- Refactor internal cache layer (#230)',
      '+  - Now uses WeakMap for automatic GC',
      '+  - Removes the manual flush call',
    ].join('\n');

    expect(collectChangelogValidationErrors(diff)).toHaveLength(0);
  });

  it('accumulates multiple errors across a complex diff', () => {
    const diff = [
      '+++ b/CHANGELOG.md',
      '+### Added',
      '+- Missing pr ref here',
      '+### Breaking Changes',
      '+- Also missing ref',
      '+### Security',
      '+- Proper entry (#999)',
    ].join('\n');

    const errors = collectChangelogValidationErrors(diff);
    // "Missing pr ref" + "Breaking Changes" category + "Also missing ref"
    expect(errors).toHaveLength(3);
  });
});
