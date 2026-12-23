import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseBaseBranch } = require('../scripts/check-changeset.js');

describe('parseBaseBranch', () => {
  it('returns the default when no --base flag is present', () => {
    expect(parseBaseBranch([])).toBe('origin/main');
    expect(parseBaseBranch(['--verbose'])).toBe('origin/main');
  });

  it('accepts a custom default', () => {
    expect(parseBaseBranch([], 'origin/develop')).toBe('origin/develop');
  });

  // Space-separated form: --base <value>
  it('resolves the space-separated form --base <value>', () => {
    expect(parseBaseBranch(['--base', 'origin/develop'])).toBe('origin/develop');
    expect(parseBaseBranch(['--verbose', '--base', 'my-branch'])).toBe('my-branch');
  });

  it('ignores --base when it is the last arg with no following value', () => {
    // No next arg — falls through to equals form check, finds none, uses default
    expect(parseBaseBranch(['--base'])).toBe('origin/main');
  });

  // Equals-sign form: --base=<value>
  it('resolves the equals-sign form --base=<value>', () => {
    expect(parseBaseBranch(['--base=origin/develop'])).toBe('origin/develop');
    expect(parseBaseBranch(['--verbose', '--base=my-branch'])).toBe('my-branch');
  });

  it('handles equals-sign values that themselves contain an equals sign', () => {
    // split('=')[1] only takes the first segment, which is the branch name
    expect(parseBaseBranch(['--base=refs/heads/feat=foo'])).toBe('refs/heads/feat');
  });

  // Simultaneous forms: space-separated wins
  it('prefers the space-separated form when both are present', () => {
    const args = ['--base', 'origin/space-wins', '--base=origin/equals-form'];
    expect(parseBaseBranch(args)).toBe('origin/space-wins');
  });

  it('prefers the space-separated form even when equals form appears first in argv', () => {
    const args = ['--base=origin/equals-first', '--base', 'origin/space-second'];
    // indexOf('--base') finds the second element; equals form is ignored
    expect(parseBaseBranch(args)).toBe('origin/space-second');
  });
});
