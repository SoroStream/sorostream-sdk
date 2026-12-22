/**
 * Issue #1052 — LocalStorageStreamCache.getWithRevalidate used to write the
 * refreshed stream to the cache unconditionally on success. When two
 * getWithRevalidate calls for the same stream overlapped (e.g. triggered by
 * two separate UI components), the slower, older refresh could resolve last
 * and overwrite the newer data already written by the faster one.
 *
 * Fix: each refresh is tagged with a sequence number per storage key, and only
 * the most recently *started* refresh is allowed to write back to the cache.
 */

import { describe, it, expect } from 'vitest';

import { LocalStorageStreamCache } from '../src/streamStateCache.js';
import type { StorageAdapter } from '../src/adapters.js';
import type { Stream } from '../src/types.js';
import { deserializeStream } from '../src/serialization.js';

function memoryAdapter(): StorageAdapter {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
  };
}

function stream(id: string, lastWithdrawTime: number): Stream {
  return deserializeStream({
    id,
    sender: 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H',
    recipient: 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H',
    token: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
    deposit: '1000000',
    flowRate: '100',
    startTime: 1_700_000_000,
    endTime: 1_700_010_000,
    lastWithdrawTime,
    status: 'Active',
    autoRenew: false,
  });
}

/** A promise whose resolution is controlled by the test. */
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
} {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const NETWORK = 'testnet';
const ID = 'stream-race';

describe('Issue #1052: overlapping getWithRevalidate refreshes for the same stream', () => {
  it('a slower, older refresh does not overwrite the newer refresh result', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    const older = deferred<Stream>();
    const newer = deferred<Stream>();

    const first = cache.getWithRevalidate(NETWORK, ID, () => older.promise);
    const second = cache.getWithRevalidate(NETWORK, ID, () => newer.promise);

    // The newer refresh resolves first and writes fresh data…
    newer.resolve(stream(ID, 1_700_005_000));
    await second.refresh;
    expect(cache.get(NETWORK, ID)?.lastWithdrawTime).toBe(1_700_005_000);

    // …then the older refresh resolves late with stale data.
    older.resolve(stream(ID, 1_700_001_000));
    const staleResult = await first.refresh;

    // The older caller still receives its own result…
    expect(staleResult.lastWithdrawTime).toBe(1_700_001_000);
    // …but the cache keeps the newer data.
    expect(cache.get(NETWORK, ID)?.lastWithdrawTime).toBe(1_700_005_000);
  });

  it('the newest refresh wins even when it resolves after an older one', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    const older = deferred<Stream>();
    const newer = deferred<Stream>();

    const first = cache.getWithRevalidate(NETWORK, ID, () => older.promise);
    const second = cache.getWithRevalidate(NETWORK, ID, () => newer.promise);

    older.resolve(stream(ID, 1_700_001_000));
    await first.refresh;
    // Superseded refresh must not write, even though it finished first.
    expect(cache.get(NETWORK, ID)).toBeUndefined();

    newer.resolve(stream(ID, 1_700_005_000));
    await second.refresh;
    expect(cache.get(NETWORK, ID)?.lastWithdrawTime).toBe(1_700_005_000);
  });

  it('a failing newer refresh leaves the previously cached value untouched', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    cache.set(NETWORK, stream(ID, 1_700_000_500));

    const older = deferred<Stream>();
    const newer = deferred<Stream>();
    const first = cache.getWithRevalidate(NETWORK, ID, () => older.promise);
    const second = cache.getWithRevalidate(NETWORK, ID, () => newer.promise);

    newer.reject(new Error('rpc down'));
    await expect(second.refresh).rejects.toThrow('rpc down');

    older.resolve(stream(ID, 1_700_001_000));
    await first.refresh;
    expect(cache.get(NETWORK, ID)?.lastWithdrawTime).toBe(1_700_000_500);
  });

  it('refreshes for different streams do not interfere with each other', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    const a = deferred<Stream>();
    const b = deferred<Stream>();

    const ra = cache.getWithRevalidate(NETWORK, 'stream-a', () => a.promise);
    const rb = cache.getWithRevalidate(NETWORK, 'stream-b', () => b.promise);

    b.resolve(stream('stream-b', 1_700_002_000));
    a.resolve(stream('stream-a', 1_700_003_000));
    await Promise.all([ra.refresh, rb.refresh]);

    expect(cache.get(NETWORK, 'stream-a')?.lastWithdrawTime).toBe(1_700_003_000);
    expect(cache.get(NETWORK, 'stream-b')?.lastWithdrawTime).toBe(1_700_002_000);
  });

  it('a later, non-overlapping refresh still writes after an earlier one completed', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());

    const first = cache.getWithRevalidate(NETWORK, ID, () =>
      Promise.resolve(stream(ID, 1_700_001_000)),
    );
    await first.refresh;
    expect(cache.get(NETWORK, ID)?.lastWithdrawTime).toBe(1_700_001_000);

    const second = cache.getWithRevalidate(NETWORK, ID, () =>
      Promise.resolve(stream(ID, 1_700_002_000)),
    );
    await second.refresh;
    expect(cache.get(NETWORK, ID)?.lastWithdrawTime).toBe(1_700_002_000);
  });
});
