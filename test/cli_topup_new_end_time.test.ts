import { describe, it, expect, vi, afterEach } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { SoroStreamClient } from '../src/SoroStreamClient.js';
import { toStroops } from '../src/utils.js';
import { cmdTopUp, formatNewEndTimeIso } from '../packages/cli/src/commands.js';

const CONTRACT_ID = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CLI cmdTopUp newEndTime ISO serialization (issue #1058)', () => {
  const secret = Keypair.random().secret();
  const isoTimestamp = '2026-12-31T23:59:59.000Z';

  it('serializes a real SDK Date newEndTime to an ISO-8601 string', async () => {
    const topUpSpy = vi.spyOn(SoroStreamClient.prototype, 'topUp').mockResolvedValue({
      txHash: 'tx-date-1',
      newEndTime: new Date(isoTimestamp),
    });
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await cmdTopUp(
      {
        network: 'testnet',
        contractId: CONTRACT_ID,
        rpc: [],
        secret,
        amount: '25',
      },
      'stream-42',
    );

    expect(topUpSpy).toHaveBeenCalledWith({
      streamId: 'stream-42',
      amount: toStroops('25'),
    });
    const parsed = JSON.parse(consoleSpy.mock.calls[0][0] as string) as {
      txHash: string;
      newEndTime: string;
    };
    expect(parsed).toEqual({
      txHash: 'tx-date-1',
      newEndTime: isoTimestamp,
    });
  });

  it('handles an already-string newEndTime from a mocked client identically to a Date', async () => {
    vi.spyOn(SoroStreamClient.prototype, 'topUp').mockResolvedValue({
      txHash: 'tx-str-1',
      newEndTime: isoTimestamp as unknown as Date,
    });
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await cmdTopUp(
      {
        network: 'testnet',
        contractId: CONTRACT_ID,
        rpc: [],
        secret,
        amount: '10',
      },
      'stream-43',
    );

    const parsed = JSON.parse(consoleSpy.mock.calls[0][0] as string) as {
      txHash: string;
      newEndTime: string;
    };
    expect(parsed).toEqual({
      txHash: 'tx-str-1',
      newEndTime: isoTimestamp,
    });
  });

  it('throws a RangeError on an invalid Date or unparseable timestamp string', () => {
    expect(() => formatNewEndTimeIso(new Date('invalid'))).toThrow(RangeError);
    expect(() => formatNewEndTimeIso('not-a-timestamp')).toThrow(RangeError);
  });
});
