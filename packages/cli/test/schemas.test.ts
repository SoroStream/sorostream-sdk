import { describe, expect, it, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { findGeneratorScript } from '../src/schemas.js';

/**
 * Creates a temporary directory tree with the given depth and optionally
 * plants `scripts/generate-schemas.js` at a specific level (0 = root).
 * Returns { root, startDir, scriptPath? }.
 */
function makeTempTree(
  depth: number,
  scriptLevel: number | null,
): { root: string; startDir: string; scriptPath: string | null } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sorostream-test-'));

  // Plant the script at `scriptLevel` levels above the leaf (i.e. at
  // root/level[scriptLevel]), if requested.
  if (scriptLevel !== null) {
    // Build the ancestor path that is `scriptLevel` hops above the eventual startDir.
    // startDir = root / l0 / l1 / ... / l(depth-1)
    // ancestor at scriptLevel above startDir = root / l0 / ... / l(depth-1-scriptLevel)
    const ancestorParts = Array.from({ length: depth - scriptLevel }, (_, i) => `l${i}`);
    const ancestorDir = path.join(root, ...ancestorParts);
    const scriptsDir = path.join(ancestorDir, 'scripts');
    fs.mkdirSync(scriptsDir, { recursive: true });
    fs.writeFileSync(path.join(scriptsDir, 'generate-schemas.js'), '// stub');
  }

  // Create the full depth tree (startDir = root/l0/l1/.../l(depth-1)).
  const startParts = Array.from({ length: depth }, (_, i) => `l${i}`);
  const startDir = path.join(root, ...startParts);
  fs.mkdirSync(startDir, { recursive: true });

  const scriptPath =
    scriptLevel !== null
      ? (() => {
          const ancestorParts = Array.from({ length: depth - scriptLevel }, (_, i) => `l${i}`);
          return path.join(root, ...ancestorParts, 'scripts', 'generate-schemas.js');
        })()
      : null;

  return { root, startDir, scriptPath };
}

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('findGeneratorScript (#1043)', () => {
  it('returns null when the script is absent at all 5 levels', () => {
    const { root, startDir } = makeTempTree(3, null);
    temps.push(root);

    const result = findGeneratorScript(startDir);
    expect(result).toBeNull();
  });

  it('returns null when the script would be found only at the 6th level (beyond the 5-hop limit)', () => {
    // depth=1 means startDir is root/l0.  We plant the script at root (1 hop
    // above startDir).  With a walk limit of 5 that is reachable, so to test
    // the boundary we need a tree where the script sits exactly one hop past
    // the 5th check.
    //
    // The loop runs i=0..4 (5 iterations). On each iteration it checks
    // dir/scripts/generate-schemas.js THEN walks up. So the directories
    // checked are: startDir, parent, grandparent, great-grandparent, and
    // great-great-grandparent (5 unique dirs). Placing the script one level
    // above that (6 hops up from startDir) means it is never found.
    //
    // We need startDir to be 6 levels deep inside root so the 6th ancestor
    // is root itself, where we plant the script.
    const { root, startDir } = makeTempTree(6, null /* don't plant via helper */);
    temps.push(root);

    // Plant script at root (6 hops above startDir = root/l0/l1/l2/l3/l4/l5).
    const scriptsDir = path.join(root, 'scripts');
    fs.mkdirSync(scriptsDir, { recursive: true });
    fs.writeFileSync(path.join(scriptsDir, 'generate-schemas.js'), '// stub');

    const result = findGeneratorScript(startDir);
    expect(result).toBeNull();
  });

  it('finds the script when it is exactly 4 hops above startDir (within the limit)', () => {
    // startDir is root/l0/l1/l2/l3/l4.  Script is at root/l0 (4 hops up).
    // The walk reaches root/l0 on iteration i=4 (the last iteration), so it
    // must succeed.
    const depth = 5; // startDir = root/l0/l1/l2/l3/l4
    const scriptLevel = 4; // script at root/l0 (4 hops above startDir)
    const { root, startDir, scriptPath } = makeTempTree(depth, scriptLevel);
    temps.push(root);

    const result = findGeneratorScript(startDir);
    expect(result).toBe(scriptPath);
  });

  it('finds the script immediately in startDir itself (0 hops)', () => {
    const { root, startDir, scriptPath } = makeTempTree(1, 1 /* script at startDir = root/l0 */);
    // depth=1 → startDir = root/l0; scriptLevel=1 → ancestor = root/l0/...(1 part removed) = root/l0 ✓
    // Re-derive: depth=1, scriptLevel=1 → ancestorParts = l0 (1 part) → ancestor = root/l0.
    temps.push(root);

    const result = findGeneratorScript(startDir);
    expect(result).toBe(scriptPath);
  });

  it('returns null for a completely flat directory with no scripts/ neighbour', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorostream-flat-'));
    temps.push(dir);

    // Walk up from a flat temp dir — the filesystem root has no
    // scripts/generate-schemas.js, so this must eventually return null.
    // (Five levels of real ancestors are almost certainly script-free.)
    const result = findGeneratorScript(dir);
    expect(result).toBeNull();
  });
});
