import { describe, it, expect } from 'vitest';
import { LocalStorageStreamCache } from '../src/streamStateCache.js';
import type { StorageAdapter } from '../src/adapters.js';
import { deserializeStream } from '../src/serialization.js';
import type { Stream } from '../src/types.js';

function memoryAdapter(): StorageAdapter {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, value),
    removeItem: (key) => void store.delete(key),
  };
}

function makeStream(id: string, lastWithdrawTime: number): Stream {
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('LocalStorageStreamCache.getWithRevalidate stale-refresh guard (issue #1052)', () => {
  it('prevents an older slower refresh from overwriting a newer refresh that already resolved', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    const olderRefresh = deferred<Stream>();
    const newerRefresh = deferred<Stream>();

    const first = cache.getWithRevalidate('testnet', 'stream-1', () => olderRefresh.promise);
    const second = cache.getWithRevalidate('testnet', 'stream-1', () => newerRefresh.promise);

    // Newer refresh finishes first with fresher state.
    const newerStream = makeStream('stream-1', 1_700_005_000);
    newerRefresh.resolve(newerStream);
    await expect(second.refresh).resolves.toEqual(newerStream);
    expect(cache.get('testnet', 'stream-1')?.lastWithdrawTime).toBe(1_700_005_000);

    // Older slower refresh resolves afterwards with stale state.
    const staleStream = makeStream('stream-1', 1_700_001_000);
    olderRefresh.resolve(staleStream);
    await expect(first.refresh).resolves.toEqual(staleStream);

    // Cache must retain the newer refresh's data, not revert to staleStream.
    expect(cache.get('testnet', 'stream-1')?.lastWithdrawTime).toBe(1_700_005_000);
  });

  it('prevents an in-flight refresh from resurrecting an entry invalidated via delete()', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    cache.set('testnet', makeStream('stream-2', 1_700_000_000));

    const inFlight = deferred<Stream>();
    const { refresh } = cache.getWithRevalidate('testnet', 'stream-2', () => inFlight.promise);

    // Entry is explicitly invalidated before the refresh settles.
    cache.delete('testnet', 'stream-2');
    expect(cache.get('testnet', 'stream-2')).toBeUndefined();

    inFlight.resolve(makeStream('stream-2', 1_700_002_000));
    await refresh;

    expect(cache.get('testnet', 'stream-2')).toBeUndefined();
  });

  it('tracks refresh versions independently per stream ID and network', async () => {
    const cache = new LocalStorageStreamCache(memoryAdapter());
    const testnetA = deferred<Stream>();
    const testnetB = deferred<Stream>();
    const mainnetA = deferred<Stream>();

    const r1 = cache.getWithRevalidate('testnet', 'stream-a', () => testnetA.promise);
    const r2 = cache.getWithRevalidate('testnet', 'stream-b', () => testnetB.promise);
    const r3 = cache.getWithRevalidate('mainnet', 'stream-a', () => mainnetA.promise);

    testnetB.resolve(makeStream('stream-b', 1_700_002_000));
    mainnetA.resolve(makeStream('stream-a', 1_700_003_000));
    testnetA.resolve(makeStream('stream-a', 1_700_001_000));

    await Promise.all([r1.refresh, r2.refresh, r3.refresh]);

    expect(cache.get('testnet', 'stream-a')?.lastWithdrawTime).toBe(1_700_001_000);
    expect(cache.get('testnet', 'stream-b')?.lastWithdrawTime).toBe(1_700_002_000);
    expect(cache.get('mainnet', 'stream-a')?.lastWithdrawTime).toBe(1_700_003_000);
  });
});
