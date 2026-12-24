import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { SoroStreamClient } from '@sorostream/sdk';

import { useClaimable } from '../src/useClaimable.js';

function makeClient(getClaimableImpl: ReturnType<typeof vi.fn>): SoroStreamClient {
  return {
    getClaimable: getClaimableImpl,
  } as unknown as SoroStreamClient;
}

describe('useClaimable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries persistently failing getClaimable calls at the exact fixed pollInterval without faster retries or backoff', async () => {
    const pollInterval = 5_000;
    const callTimestamps: number[] = [];
    const getClaimable = vi.fn().mockImplementation(async () => {
      callTimestamps.push(Date.now());
      throw new Error('RPC rate limit exceeded (429)');
    });
    const client = makeClient(getClaimable);

    const { result, unmount } = renderHook(() => useClaimable(client, 'stream-1', pollInterval));

    // Flush initial mount call microtasks.
    await act(async () => {
      await Promise.resolve();
    });

    expect(getClaimable).toHaveBeenCalledTimes(1);
    expect(getClaimable).toHaveBeenCalledWith('stream-1');
    expect(result.current.claimable).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error?.message).toBe('RPC rate limit exceeded (429)');

    // Verify across 4 consecutive retry cycles that failure never retries earlier
    // than pollInterval and never applies exponential backoff on repeated errors.
    for (let attempt = 2; attempt <= 5; attempt++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(pollInterval - 1);
      });
      expect(getClaimable).toHaveBeenCalledTimes(attempt - 1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(getClaimable).toHaveBeenCalledTimes(attempt);
      expect(result.current.loading).toBe(false);
      expect(result.current.error?.message).toBe('RPC rate limit exceeded (429)');
      expect(result.current.claimable).toBeNull();
    }

    const deltas = callTimestamps.slice(1).map((t, i) => t - callTimestamps[i]!);
    expect(deltas).toEqual([pollInterval, pollInterval, pollInterval, pollInterval]);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(pollInterval * 3);
    });
    expect(getClaimable).toHaveBeenCalledTimes(5);
  });

  it('uses the identical polling cadence on the error path and the success path', async () => {
    const pollInterval = 12_000;
    const errorTimes: number[] = [];
    const successTimes: number[] = [];

    const failingClient = makeClient(
      vi.fn().mockImplementation(async () => {
        errorTimes.push(Date.now());
        throw new Error('network timeout');
      }),
    );
    const succeedingClient = makeClient(
      vi.fn().mockImplementation(async () => {
        successTimes.push(Date.now());
        return 250_000n;
      }),
    );

    const failingHook = renderHook(() => useClaimable(failingClient, 's-err', pollInterval));
    const succeedingHook = renderHook(() => useClaimable(succeedingClient, 's-ok', pollInterval));

    await act(async () => {
      await Promise.resolve();
    });

    for (let tick = 0; tick < 3; tick++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(pollInterval);
      });
    }

    expect(errorTimes).toHaveLength(4);
    expect(successTimes).toHaveLength(4);
    expect(errorTimes).toEqual(successTimes);
    expect(failingHook.result.current.error?.message).toBe('network timeout');
    expect(succeedingHook.result.current.claimable).toBe(250_000n);

    failingHook.unmount();
    succeedingHook.unmount();
  });

  it('recovers cleanly when a subsequent fixed-interval retry succeeds and coerces non-Error throws', async () => {
    const pollInterval = 3_000;
    const getClaimable = vi
      .fn()
      .mockRejectedValueOnce('raw rpc rejection')
      .mockRejectedValueOnce(new Error('temporary 503'))
      .mockResolvedValue(900_000n);
    const client = makeClient(getClaimable);

    const { result, unmount } = renderHook(() => useClaimable(client, 'stream-42', pollInterval));

    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.error?.message).toBe('raw rpc rejection');
    expect(result.current.claimable).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(pollInterval);
    });
    expect(result.current.error?.message).toBe('temporary 503');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(pollInterval);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.claimable).toBe(900_000n);
    expect(result.current.loading).toBe(false);

    unmount();
  });
});
