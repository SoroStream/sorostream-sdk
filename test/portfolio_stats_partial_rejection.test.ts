import { describe, it, expect, vi } from 'vitest';
import { getPortfolioStats } from '../src/portfolioAnalytics.js';
import type { Stream } from '../src/types.js';

const ADDRESS = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H';

function makeActiveStream(id: string): Stream {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    id,
    sender: ADDRESS,
    recipient: 'GD5DJQDDBKGAYNEAXU562HYGOOSYAEOO6AS53PZXBOZGCP5M2OPGMZV3',
    token: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
    deposit: 1_000_000n,
    flowRate: 100n,
    startTime: nowSec - 100,
    endTime: nowSec + 10_000,
    lastWithdrawTime: nowSec - 100,
    status: 'Active',
    autoRenew: false,
  };
}

describe('getPortfolioStats partial fetcher rejection (issue #1049)', () => {
  it('rejects immediately when getStreamsByRecipient rejects while getStreamsBySender resolves', async () => {
    const getStreamsBySender = vi.fn().mockResolvedValue([makeActiveStream('sent-1')]);
    const getStreamsByRecipient = vi.fn().mockRejectedValue(new Error('recipient RPC failure'));

    await expect(
      getPortfolioStats(ADDRESS, getStreamsBySender, getStreamsByRecipient),
    ).rejects.toThrow('recipient RPC failure');

    expect(getStreamsBySender).toHaveBeenCalledWith(ADDRESS);
    expect(getStreamsByRecipient).toHaveBeenCalledWith(ADDRESS);
  });

  it('rejects immediately when getStreamsBySender rejects even before a slow getStreamsByRecipient settles', async () => {
    const neverSettlingRecipient = vi.fn(() => new Promise<Stream[]>(() => {}));
    const failingSender = vi.fn().mockRejectedValue(new Error('sender RPC failure'));

    await expect(getPortfolioStats(ADDRESS, failingSender, neverSettlingRecipient)).rejects.toThrow(
      'sender RPC failure',
    );

    expect(failingSender).toHaveBeenCalledWith(ADDRESS);
    expect(neverSettlingRecipient).toHaveBeenCalledWith(ADDRESS);
  });
});
