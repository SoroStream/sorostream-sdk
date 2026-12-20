import { describe, it, expect, vi } from 'vitest';
import { createAsyncStorageAdapter } from '../src/index.js';
import type { AsyncStorageLike } from '../src/index.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createAsyncStorageAdapter.hydrate() deduplication guard (issue #1062)', () => {
  it('calls asyncStorage.getItem only once for back-to-back getItem calls while hydration is in flight', async () => {
    const pendingHydration = deferred<string | null>();
    const getItem = vi.fn(() => pendingHydration.promise);
    const asyncStorage: AsyncStorageLike = {
      getItem,
      setItem: vi.fn(async () => {}),
      removeItem: vi.fn(async () => {}),
    };

    const adapter = createAsyncStorageAdapter(asyncStorage);

    // Back-to-back reads on an uncached key before hydration settles.
    expect(adapter.getItem('audit-log')).toBeNull();
    expect(adapter.getItem('audit-log')).toBeNull();
    expect(adapter.getItem('audit-log')).toBeNull();

    // The `hydrating` Set must prevent duplicate concurrent hydrations for the same key.
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(getItem).toHaveBeenCalledWith('audit-log');

    // Once hydration resolves, the hydrated value is served from cache with no extra read.
    pendingHydration.resolve('["entry-1"]');
    await pendingHydration.promise;
    await Promise.resolve();

    expect(adapter.getItem('audit-log')).toBe('["entry-1"]');
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it('hydrates distinct keys independently without blocking each other', () => {
    const getItem = vi.fn(() => new Promise<string | null>(() => {}));
    const asyncStorage: AsyncStorageLike = {
      getItem,
      setItem: vi.fn(async () => {}),
      removeItem: vi.fn(async () => {}),
    };

    const adapter = createAsyncStorageAdapter(asyncStorage);

    adapter.getItem('key-a');
    adapter.getItem('key-a');
    adapter.getItem('key-b');
    adapter.getItem('key-b');

    expect(getItem).toHaveBeenCalledTimes(2);
    expect(getItem).toHaveBeenNthCalledWith(1, 'key-a');
    expect(getItem).toHaveBeenNthCalledWith(2, 'key-b');
  });
});
