import { describe, it, expect, vi } from 'vitest';
import { getPortfolioStats } from '../src/portfolioAnalytics.js';

describe('getPortfolioStats', () => {
  it('rejects with the recipient fetcher error when it rejects while sender resolves', async () => {
    const err = new Error('recipient fetcher failed');
    const getStreamsBySender = vi.fn(async () => [
      { id: '1', sender: 'addr', recipient: 'other', amount: 10n },
    ]);
    const getStreamsByRecipient = vi.fn(async () => {
      throw err;
    });

    await expect(
      getPortfolioStats('addr', getStreamsBySender as any, getStreamsByRecipient as any),
    ).rejects.toBe(err);

    expect(getStreamsBySender).toHaveBeenCalledTimes(1);
    expect(getStreamsByRecipient).toHaveBeenCalledTimes(1);
  });

  it('rejects with the sender fetcher error when it rejects while recipient resolves', async () => {
    const err = new Error('sender fetcher failed');
    const getStreamsBySender = vi.fn(async () => {
      throw err;
    });
    const getStreamsByRecipient = vi.fn(async () => [
      { id: '2', sender: 'other', recipient: 'addr', amount: 5n },
    ]);

    await expect(
      getPortfolioStats('addr', getStreamsBySender as any, getStreamsByRecipient as any),
    ).rejects.toBe(err);

    expect(getStreamsBySender).toHaveBeenCalledTimes(1);
    expect(getStreamsByRecipient).toHaveBeenCalledTimes(1);
  });

  it('rejects immediately without waiting for the other fetcher to settle', async () => {
    const err = new Error('fail fast');
    const getStreamsBySender = vi.fn(
      () =>
        new Promise<any>(() => {
          // never settles
        }),
    );
    const getStreamsByRecipient = vi.fn(async () => {
      throw err;
    });

    await expect(
      getPortfolioStats('addr', getStreamsBySender as any, getStreamsByRecipient as any),
    ).rejects.toBe(err);

    expect(getStreamsBySender).toHaveBeenCalledTimes(1);
    expect(getStreamsByRecipient).toHaveBeenCalledTimes(1);
  });
});
