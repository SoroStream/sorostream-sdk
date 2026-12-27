import { describe, it, expect } from 'vitest';
import { MockSoroStreamClient } from '../src/mock.js';
import type { StreamEvent } from '../src/types.js';

/** #1077: mock history is returned oldest first, like the indexer. */
describe('MockSoroStreamClient.getStreamHistory order (#1077)', () => {
  const event = (streamId: string, type: string, timestamp: number) =>
    ({
      type,
      streamId,
      txHash: `tx-${timestamp}`,
      ledger: 0,
      timestamp,
      data: {},
    }) as unknown as StreamEvent;

  it('returns only the stream’s events, in the order they happened', async () => {
    const client = new MockSoroStreamClient();
    const emit = (e: StreamEvent) => (client as unknown as { emit(e: StreamEvent): void }).emit(e);
    emit(event('1', 'StreamCreated', 1));
    emit(event('2', 'StreamCreated', 2));
    emit(event('1', 'StreamWithdrawn', 3));
    emit(event('1', 'StreamCancelled', 4));

    const { events: history, hasMore } = await client.getStreamHistory('1');

    expect(history.map((e) => e.type)).toEqual([
      'StreamCreated',
      'StreamWithdrawn',
      'StreamCancelled',
    ]);
    expect(hasMore).toBe(false);
    expect((await client.getStreamHistory('missing')).events).toEqual([]);
  });
});
