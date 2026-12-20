import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { SoroStreamClient } from '../../../src/SoroStreamClient.js';
import { useWithdraw } from '../src/useWithdraw.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useWithdraw unmount safety (issue #1042)', () => {
  it('does not update React state or emit warnings when unmounted before withdraw resolves', async () => {
    const pending = deferred<{ txHash: string; amount: string }>();
    const client = {
      withdraw: vi.fn(() => pending.promise),
    } as unknown as SoroStreamClient;

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useWithdraw(client));

    const withdrawPromise = result.current.withdraw('42');

    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.loading).toBe(true);

    // Unmount component while the withdraw request is still in flight.
    unmount();

    await act(async () => {
      pending.resolve({ txHash: 'tx-after-unmount', amount: '100' });
      await expect(withdrawPromise).resolves.toEqual({
        txHash: 'tx-after-unmount',
        amount: '100',
      });
    });

    // No post-unmount state updates or React act/unmounted warnings.
    expect(result.current.txResult).toBeNull();
    expect(result.current.error).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('does not update React state when unmounted before withdraw rejects', async () => {
    const pending = deferred<{ txHash: string; amount: string }>();
    const client = {
      withdraw: vi.fn(() => pending.promise),
    } as unknown as SoroStreamClient;

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useWithdraw(client));

    const withdrawPromise = result.current.withdraw('42');

    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.loading).toBe(true);

    unmount();

    await act(async () => {
      pending.reject(new Error('rpc timeout'));
      await expect(withdrawPromise).rejects.toThrow('rpc timeout');
    });

    expect(result.current.error).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
