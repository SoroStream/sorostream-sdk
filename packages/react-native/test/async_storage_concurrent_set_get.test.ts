import { describe, it, expect, vi } from 'vitest';
import { createAsyncStorageAdapter } from '../src/index.js';
import type { AsyncStorageLike } from '../src/index.js';

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createAsyncStorageAdapter concurrent setItem / getItem ordering (issue #1061)', () => {
  it('returns the newly written value synchronously from getItem while asyncStorage.setItem is still in flight', async () => {
    const pendingWrite = deferred<void>();
    const backing = new Map<string, string>([['k', 'old']]);

    const asyncStorage: AsyncStorageLike = {
      getItem: vi.fn(async (key: string) => backing.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) =>
        pendingWrite.promise.then(() => {
          backing.set(key, value);
        }),
      ),
      removeItem: vi.fn(async (key: string) => {
        backing.delete(key);
      }),
    };

    const adapter = createAsyncStorageAdapter(asyncStorage);

    // Hydrate the key first so an older value exists in the in-memory cache.
    expect(adapter.getItem('k')).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    expect(adapter.getItem('k')).toBe('old');

    // Start setItem('k', 'new') whose background persistence promise has NOT resolved yet.
    adapter.setItem('k', 'new');
    expect(asyncStorage.setItem).toHaveBeenCalledWith('k', 'new');

    // Before pendingWrite resolves, getItem('k') must return 'new', not stale 'old'.
    expect(adapter.getItem('k')).toBe('new');

    // Resolve background persistence and verify value remains 'new'.
    pendingWrite.resolve();
    await pendingWrite.promise;
    expect(adapter.getItem('k')).toBe('new');
    expect(backing.get('k')).toBe('new');
  });

  it('returns the written value immediately even on a cold key with an in-flight setItem', () => {
    const neverResolvingWrite = new Promise<void>(() => {});
    const asyncStorage: AsyncStorageLike = {
      getItem: vi.fn(async () => 'stale-from-disk'),
      setItem: vi.fn(() => neverResolvingWrite),
      removeItem: vi.fn(async () => {}),
    };

    const adapter = createAsyncStorageAdapter(asyncStorage);
    adapter.setItem('k', 'new');

    expect(adapter.getItem('k')).toBe('new');
    // Because cache already has 'k', getItem must not trigger a redundant hydration read.
    expect(asyncStorage.getItem).not.toHaveBeenCalled();
  });
});
