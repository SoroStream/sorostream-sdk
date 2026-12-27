#!/usr/bin/env node
const { execSync } = require('child_process');

/**
 * Parses the --base option from a process.argv-style args array.
 *
 * Two invocation styles are supported and are intentionally equivalent:
 *   --base origin/main      (space-separated)
 *   --base=origin/main      (equals-sign-separated)
 *
 * When both styles appear in the same args array the space-separated form
 * takes precedence because `args.indexOf('--base')` is checked first.
 * This is a deliberate "first match wins" policy, not a silent bug:
 * mixing both forms in a single call is a caller error and the first
 * recognised value is the most predictable outcome.
 *
 * @param {string[]} args  - Array of CLI arguments (usually process.argv.slice(2))
 * @param {string}   defaultBranch - Value to return when neither form is present
 * @returns {string} The resolved base-branch value
 */
function parseBaseBranch(args, defaultBranch = 'origin/main') {
  const baseIndex = args.indexOf('--base');
  if (baseIndex !== -1 && args[baseIndex + 1]) {
    return args[baseIndex + 1];
  }
  const baseArg = args.find((a) => a.startsWith('--base='));
  if (baseArg) {
    return baseArg.split('=')[1];
  }
  return defaultBranch;
}

// Export for unit testing; the guard keeps this a no-op when run as a script.
if (typeof module !== 'undefined') {
  module.exports = { parseBaseBranch };
}

// Only run as a CLI script when executed directly (not when require()'d by tests).
if (require.main === module) {
  try {
    // Get base branch from args, default to origin/main
    const args = process.argv.slice(2);
    const baseBranch = parseBaseBranch(args);

    // Get changed files
    let diffOutput = '';
    try {
      diffOutput = execSync(`git diff --name-only ${baseBranch}...HEAD`).toString().trim();
    } catch (err) {
      // If exact diff fails, fallback to standard diff
      diffOutput = execSync(`git diff --name-only ${baseBranch} HEAD`).toString().trim();
    }

    const changedFiles = diffOutput.split('\n').filter(Boolean);

    if (changedFiles.length === 0) {
      console.log('No files changed.');
      process.exit(0);
    }

    // Define what paths require a changeset
    const requiresChangeset = changedFiles.some(
      (f) => f.startsWith('src/') || f.startsWith('packages/'),
    );

    if (requiresChangeset) {
      const changesetAdded = changedFiles.some(
        (f) => f.startsWith('.changeset/') && f.endsWith('.md') && !f.includes('README.md'),
      );

      if (!changesetAdded) {
        console.error(
          '❌ Error: Changes to public API detected without a corresponding changeset.',
        );
        console.error('Please run "npx changeset add" to create a changeset file and commit it.');
        process.exit(1);
      } else {
        console.log('✅ Changeset check passed: Changesets found for public API modifications.');
      }
    } else {
      console.log('✅ Changeset check passed: No public API modifications detected.');
    }
  } catch (e) {
    console.error('Error running changeset check:', e.message);
    process.exit(1);
  }
} // end require.main === module
