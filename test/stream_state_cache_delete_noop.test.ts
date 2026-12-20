import { describe, it, expect, vi } from 'vitest';
import { LocalStorageStreamCache } from '../src/streamStateCache.js';
import type { StorageAdapter } from '../src/adapters.js';
import { deserializeStream } from '../src/serialization.js';
import type { Stream } from '../src/types.js';

function makeStream(id: string): Stream {
  return deserializeStream({
    id,
    sender: 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H',
    recipient: 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H',
    token: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
    deposit: '1000000',
    flowRate: '100',
    startTime: 1_700_000_000,
    endTime: 1_700_010_000,
    lastWithdrawTime: 1_700_000_000,
    status: 'Active',
    autoRenew: false,
  });
}

describe('LocalStorageStreamCache.delete() on never-set keys (issue #1054)', () => {
  it('completes as a silent no-op without throwing or mutating other cached entries', () => {
    const store = new Map<string, string>();
    const removeItem = vi.fn((key: string) => {
      store.delete(key);
    });
    const adapter: StorageAdapter = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => void store.set(key, value),
      removeItem,
    };

    const cache = new LocalStorageStreamCache(adapter);
    const existing = makeStream('stream-existing');
    cache.set('testnet', existing);

    const sizeBefore = store.size;

    expect(() => cache.delete('testnet', 'stream-never-cached')).not.toThrow();
    expect(removeItem).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(sizeBefore);
    expect(cache.get('testnet', 'stream-never-cached')).toBeUndefined();
    expect(cache.get('testnet', 'stream-existing')).toEqual(existing);
  });

  it('swallows storage.removeItem errors consistently with set()/get() never-throw contract', () => {
    const adapter: StorageAdapter = {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => {
        throw new Error('SecurityError: storage unavailable');
      },
    };

    const cache = new LocalStorageStreamCache(adapter);
    expect(() => cache.delete('testnet', 'stream-never-cached')).not.toThrow();
  });
});
