import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { SoroStreamClient } from '@sorostream/sdk';
import { useClaimable } from '../src/useClaimable.js';

describe('useClaimable error-path retry cadence (#1153)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries persistently failing getClaimable calls at the exact fixed pollInterval without accelerating or backing off', async () => {
    const pollInterval = 5_000;
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const getClaimable = vi.fn().mockRejectedValue(new Error('RPC 429 rate limited'));
    const client = { getClaimable } as unknown as SoroStreamClient;

    const { result, unmount } = renderHook(() => useClaimable(client, 'stream-1', pollInterval));

    // Initial fetch runs immediately on mount and fails
    await act(async () => {
      await Promise.resolve();
    });
    expect(getClaimable).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(false);
    expect(result.current.error?.message).toBe('RPC 429 rate limited');
    expect(result.current.claimable).toBeNull();

    // Advance across 3 more consecutive failure cycles; verify it never retries early
    // and never backs off beyond the fixed pollInterval.
    for (let cycle = 2; cycle <= 4; cycle++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(pollInterval - 1);
      });
      expect(getClaimable).toHaveBeenCalledTimes(cycle - 1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(getClaimable).toHaveBeenCalledTimes(cycle);
      expect(result.current.loading).toBe(false);
      expect(result.current.error?.message).toBe('RPC 429 rate limited');
    }

    const scheduledDelays = setTimeoutSpy.mock.calls.map(([, delay]) => delay);
    expect(scheduledDelays).toEqual([pollInterval, pollInterval, pollInterval, pollInterval]);

    // Unmounting must cancel the pending retry timer
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(pollInterval * 3);
    });
    expect(getClaimable).toHaveBeenCalledTimes(4);
  });

  it('uses the identical pollInterval for both success and error branches', async () => {
    const pollInterval = 2_500;
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const getClaimable = vi
      .fn()
      .mockResolvedValueOnce(100n)
      .mockRejectedValueOnce(new Error('temporary RPC outage'))
      .mockResolvedValueOnce(250n);
    const client = { getClaimable } as unknown as SoroStreamClient;

    const { result, unmount } = renderHook(() => useClaimable(client, 'stream-2', pollInterval));

    // Cycle 1: success
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.claimable).toBe(100n);
    expect(result.current.error).toBeNull();

    // Cycle 2: failure scheduled after exact pollInterval
    await act(async () => {
      await vi.advanceTimersByTimeAsync(pollInterval);
    });
    expect(getClaimable).toHaveBeenCalledTimes(2);
    expect(result.current.error?.message).toBe('temporary RPC outage');

    // Cycle 3: recovery scheduled after exact same pollInterval
    await act(async () => {
      await vi.advanceTimersByTimeAsync(pollInterval);
    });
    expect(getClaimable).toHaveBeenCalledTimes(3);
    expect(result.current.claimable).toBe(250n);
    expect(result.current.error).toBeNull();

    const scheduledDelays = setTimeoutSpy.mock.calls.map(([, delay]) => delay);
    expect(scheduledDelays).toEqual([pollInterval, pollInterval, pollInterval]);

    unmount();
  });
});
