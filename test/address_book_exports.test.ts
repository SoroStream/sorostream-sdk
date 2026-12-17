/**
 * Package `exports` map test for the `/address-book` subpath (issue #1072).
 *
 * `@sorostream/sdk/address-book` is a public entry point (issue #755). This
 * suite checks that the subpath resolves under both module systems, and that
 * it exposes exactly the address-book API with nothing else re-exported:
 *
 *  1. Source level: `import '@sorostream/sdk/address-book'` through the
 *     vitest alias, so the check runs without a build.
 *  2. The `exports` map in package.json: the `./address-book` entry has
 *     `types` / `import` / `require` conditions, and tsup builds it.
 *  3. The built package: a real Node.js ESM `import` and CJS `require` of
 *     `@sorostream/sdk/address-book`, resolved by Node through the `exports`
 *     map (package self-reference). These need `dist/`; run them with
 *     `npm run test:exports`, which builds first, the same as
 *     `test:treeshake` (#643).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as addressBook from '@sorostream/sdk/address-book';

// Same convention as test/tree_shaking.test.ts: vitest runs from the repo root.
const ROOT = path.resolve('.');
const SUBPATH = '@sorostream/sdk/address-book';

/** The complete runtime surface of the subpath, and nothing more. */
const EXPECTED_EXPORTS = [
  'AddressBookNotFoundError',
  'AddressBookValidationError',
  'InMemoryAddressBook',
  'PersistedAddressBook',
].sort();

/** Runtime export names, ignoring the CJS interop marker tsup adds. */
function exportNames(mod: Record<string, unknown>): string[] {
  return Object.keys(mod)
    .filter((key) => key !== '__esModule')
    .sort();
}

interface PackageJson {
  name: string;
  exports: Record<string, unknown>;
  scripts: Record<string, string>;
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as PackageJson;

describe(`${SUBPATH} source entry (issue #1072)`, () => {
  it('exports exactly the address-book classes and error classes', () => {
    expect(exportNames(addressBook)).toEqual(EXPECTED_EXPORTS);
  });

  it('exports the classes as constructors', () => {
    expect(typeof addressBook.InMemoryAddressBook).toBe('function');
    expect(typeof addressBook.PersistedAddressBook).toBe('function');
    expect(new addressBook.InMemoryAddressBook()).toBeInstanceOf(addressBook.InMemoryAddressBook);
  });

  it('exports the error classes as Error subclasses', () => {
    expect(addressBook.AddressBookValidationError.prototype).toBeInstanceOf(Error);
    expect(addressBook.AddressBookNotFoundError.prototype).toBeInstanceOf(Error);
  });

  it('does not re-export the root SDK surface', () => {
    const names = Object.keys(addressBook);
    for (const leaked of ['SoroStreamClient', 'SoroStreamError', 'isValidStellarAddress']) {
      expect(names).not.toContain(leaked);
    }
  });
});

describe(`package.json exports map for ${SUBPATH} (issue #1072)`, () => {
  it('declares the ./address-book subpath with types, import and require conditions', () => {
    expect(pkg.name).toBe('@sorostream/sdk');
    expect(pkg.exports['./address-book']).toEqual({
      types: './dist/address-book.d.ts',
      import: './dist/address-book.mjs',
      require: './dist/address-book.js',
    });
  });

  it('lists types before import/require so TypeScript picks it up first', () => {
    const conditions = Object.keys(pkg.exports['./address-book'] as Record<string, string>);
    expect(conditions[0]).toBe('types');
  });

  it('builds src/address-book.ts as its own tsup entry', () => {
    expect(pkg.scripts['build']).toContain('src/address-book.ts');
  });
});

const DIST_FILES = ['address-book.js', 'address-book.mjs', 'address-book.d.ts'].map((file) =>
  path.join(ROOT, 'dist', file),
);
const hasBuild = DIST_FILES.every((file) => fs.existsSync(file));

describe.skipIf(!hasBuild)(
  `${SUBPATH} resolved by Node through the exports map (issue #1072, needs \`npm run build\`)`,
  () => {
    // The probe scripts must live inside the package directory, so that Node
    // resolves `@sorostream/sdk/...` as a self-reference through this
    // package.json's `exports` map rather than through node_modules or the
    // vitest aliases.
    let probeDir: string;

    beforeAll(() => {
      probeDir = fs.mkdtempSync(path.join(ROOT, '.address-book-exports-'));
    });

    afterAll(() => {
      fs.rmSync(probeDir, { recursive: true, force: true });
    });

    function runProbe(fileName: string, source: string): { file: string | null; keys: string[] } {
      const file = path.join(probeDir, fileName);
      fs.writeFileSync(file, source);
      const stdout = execFileSync(process.execPath, [file], { cwd: ROOT, encoding: 'utf8' });
      return JSON.parse(stdout.trim()) as { file: string | null; keys: string[] };
    }

    it('resolves under ESM import to dist/address-book.mjs with the exact exports', () => {
      const result = runProbe(
        'probe.mjs',
        `import * as mod from '${SUBPATH}';
         // import.meta.resolve is unflagged from Node 20.6; report null before that.
         const file =
           typeof import.meta.resolve === 'function'
             ? String(await import.meta.resolve('${SUBPATH}'))
             : null;
         const keys = Object.keys(mod).filter((k) => k !== '__esModule').sort();
         process.stdout.write(JSON.stringify({ file, keys }));`,
      );

      if (result.file !== null) {
        expect(result.file.endsWith('/dist/address-book.mjs')).toBe(true);
      }
      expect(result.keys).toEqual(EXPECTED_EXPORTS);
    });

    it('resolves under CJS require to dist/address-book.js with the exact exports', () => {
      const result = runProbe(
        'probe.cjs',
        `const mod = require('${SUBPATH}');
         const file = require.resolve('${SUBPATH}');
         const keys = Object.keys(mod).filter((k) => k !== '__esModule').sort();
         process.stdout.write(JSON.stringify({ file, keys }));`,
      );

      expect(path.normalize(result.file ?? '')).toBe(path.join(ROOT, 'dist', 'address-book.js'));
      expect(result.keys).toEqual(EXPECTED_EXPORTS);
    });

    it('exposes working constructors and Error subclasses under both module systems', () => {
      const check = `
        const ok =
          typeof mod.InMemoryAddressBook === 'function' &&
          typeof mod.PersistedAddressBook === 'function' &&
          new mod.InMemoryAddressBook() instanceof mod.InMemoryAddressBook &&
          new mod.AddressBookValidationError('alias', 'bad') instanceof Error &&
          new mod.AddressBookNotFoundError('alias') instanceof Error;
        process.stdout.write(JSON.stringify({ file: '', keys: [String(ok)] }));`;

      const esm = runProbe('check.mjs', `import * as mod from '${SUBPATH}';${check}`);
      const cjs = runProbe('check.cjs', `const mod = require('${SUBPATH}');${check}`);

      expect(esm.keys).toEqual(['true']);
      expect(cjs.keys).toEqual(['true']);
    });
  },
);
