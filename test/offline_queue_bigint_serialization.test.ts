/**
 * Tests for Issue #1085: OfflineWriteQueue serializes bigint arguments through its persistence layer.
 */
import { describe, it, expect } from 'vitest';
import { OfflineWriteQueue, DEFAULT_QUEUE_OPTIONS } from '../src/offlineQueue.js';
import type { PersistedQueuedOperation } from '../src/offlineQueue.js';
import type { StorageAdapter } from '../src/adapters.js';
import { InMemoryEventBus } from '../src/eventBus.js';

const STORAGE_KEY = 'test:bigint-queue';
// larger than Number.MAX_SAFE_INTEGER, so a lossy number round trip would change it
const HUGE = 9_007_199_254_740_993_123n;

function createMemoryStorage(): StorageAdapter & { raw(): string | null } {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    raw: () => store.get(STORAGE_KEY) ?? null,
  };
}

function newQueue(storage: StorageAdapter, seen?: PersistedQueuedOperation[]): OfflineWriteQueue {
  return new OfflineWriteQueue(
    {
      ...DEFAULT_QUEUE_OPTIONS,
      enabled: true,
      storage,
      storageKey: STORAGE_KEY,
      rehydrateExecutor: (entry) => async () => {
        seen?.push(entry);
        return entry.id;
      },
    },
    new InMemoryEventBus(),
  );
}

describe('OfflineWriteQueue bigint serialization (#1085)', () => {
  it('writes bigint arguments to storage as tagged strings instead of throwing', () => {
    const storage = createMemoryStorage();
    const queue = newQueue(storage);

    queue.enqueue('withdraw', async () => 'ok', 0, { streamId: '7', amount: HUGE });

    const raw = storage.raw();
    expect(raw).not.toBeNull();
    const persisted = JSON.parse(raw as string) as Array<{ payload: { amount: unknown } }>;
    expect(persisted).toHaveLength(1);
    expect(persisted[0].payload.amount).toEqual({ __sorostreamBigInt: HUGE.toString() });
  });

  it('restores bigint arguments exactly, including nested values and values beyond 2^53', async () => {
    const storage = createMemoryStorage();
    newQueue(storage).enqueue('createStream', async () => 'ok', 0, {
      recipient: 'GABC',
      amounts: [1n, HUGE, 0n],
      terms: { total: -HUGE, rate: 5, label: 'monthly' },
    });

    const restored: PersistedQueuedOperation[] = [];
    const reloaded = newQueue(storage, restored);
    expect(reloaded.size).toBe(1);
    await reloaded.markOnline();

    expect(restored).toHaveLength(1);
    const payload = restored[0].payload as {
      recipient: string;
      amounts: bigint[];
      terms: { total: bigint; rate: number; label: string };
    };
    expect(payload.amounts).toEqual([1n, HUGE, 0n]);
    expect(typeof payload.amounts[1]).toBe('bigint');
    expect(payload.terms.total).toBe(-HUGE);
    // non-bigint values are left alone
    expect(payload.recipient).toBe('GABC');
    expect(payload.terms.rate).toBe(5);
    expect(payload.terms.label).toBe('monthly');
  });

  it('does not turn plain strings that look like numbers into bigints', async () => {
    const storage = createMemoryStorage();
    newQueue(storage).enqueue('withdraw', async () => 'ok', 0, { amount: '123', big: 123n });

    const restored: PersistedQueuedOperation[] = [];
    await newQueue(storage, restored).markOnline();

    expect(restored[0].payload).toEqual({ amount: '123', big: 123n });
  });
});
