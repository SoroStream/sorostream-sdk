import { describe, it, expect } from 'vitest';
import { LocalStorageStreamCache } from '../src/streamStateCache.js';
import type { StorageAdapter } from '../src/adapters.js';
import { deserializeStream } from '../src/serialization.js';
import type { Stream } from '../src/types.js';

function makeStream(id: string, deposit: string, lastWithdrawTime: number): Stream {
  return deserializeStream({
    id,
    sender: 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H',
    recipient: 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H',
    token: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
    deposit,
    flowRate: '100',
    startTime: 1_700_000_000,
    endTime: 1_700_010_000,
    lastWithdrawTime,
    status: 'Active',
    autoRenew: false,
  });
}

describe('LocalStorageStreamCache.set() quota-exceeded resilience (issue #1053)', () => {
  it('silently discards a failed write and preserves the previously cached value intact', () => {
    const store = new Map<string, string>();
    let failWrites = false;

    const adapter: StorageAdapter = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        if (failWrites) {
          const err = new Error('QuotaExceededError: storage quota exceeded');
          err.name = 'QuotaExceededError';
          throw err;
        }
        store.set(key, value);
      },
      removeItem: (key) => void store.delete(key),
    };

    const cache = new LocalStorageStreamCache(adapter);
    const initialStream = makeStream('stream-quota-1', '1000000', 1_700_001_000);
    cache.set('testnet', initialStream);

    // Trigger quota failure on subsequent overwrite attempt.
    failWrites = true;
    const updatedStream = makeStream('stream-quota-1', '2000000', 1_700_005_000);
    expect(() => cache.set('testnet', updatedStream)).not.toThrow();

    // Prior cached value remains fully readable and uncorrupted.
    const cached = cache.get('testnet', 'stream-quota-1');
    expect(cached).toEqual(initialStream);
    expect(cached?.deposit).toBe(1_000_000n);
    expect(cached?.lastWithdrawTime).toBe(1_700_001_000);
  });

  it('does not throw when setItem fails on a previously uncached key', () => {
    const adapter: StorageAdapter = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    };

    const cache = new LocalStorageStreamCache(adapter);
    expect(() =>
      cache.set('testnet', makeStream('stream-uncached', '500000', 1_700_000_000)),
    ).not.toThrow();
    expect(cache.get('testnet', 'stream-uncached')).toBeUndefined();
  });
});
