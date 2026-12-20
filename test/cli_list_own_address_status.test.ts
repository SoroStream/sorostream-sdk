import { describe, it, expect, vi, afterEach } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { SoroStreamClient } from '../src/SoroStreamClient.js';
import { cmdList } from '../packages/cli/src/commands.js';

const CONTRACT_ID = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CLI cmdList --status filter on own-address branch (issue #1060)', () => {
  it('passes activeOnly: true to getStreamsBySender when --sender and --recipient are omitted and --status active is set', async () => {
    const secret = Keypair.random().secret();
    const ownAddress = Keypair.fromSecret(secret).publicKey();

    const getStreamsBySenderSpy = vi
      .spyOn(SoroStreamClient.prototype, 'getStreamsBySender')
      .mockResolvedValue({ items: [], nextCursor: undefined, totalCount: 0 } as never);
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await cmdList({
      network: 'testnet',
      contractId: CONTRACT_ID,
      rpc: [],
      secret,
      status: 'active',
      limit: 25,
      cursor: 'cursor-1',
    });

    expect(getStreamsBySenderSpy).toHaveBeenCalledTimes(1);
    expect(getStreamsBySenderSpy).toHaveBeenCalledWith(
      ownAddress,
      { limit: 25, cursor: 'cursor-1' },
      { activeOnly: true },
    );
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('passes activeOnly: false on the own-address branch when --status is omitted or non-active, matching --sender', async () => {
    const secret = Keypair.random().secret();
    const ownAddress = Keypair.fromSecret(secret).publicKey();
    const explicitSender = Keypair.random().publicKey();

    const getStreamsBySenderSpy = vi
      .spyOn(SoroStreamClient.prototype, 'getStreamsBySender')
      .mockResolvedValue({ items: [], nextCursor: undefined, totalCount: 0 } as never);
    vi.spyOn(console, 'log').mockImplementation(() => {});

    await cmdList({
      network: 'testnet',
      contractId: CONTRACT_ID,
      rpc: [],
      secret,
      status: 'completed',
    });

    await cmdList({
      network: 'testnet',
      contractId: CONTRACT_ID,
      rpc: [],
      secret,
      sender: explicitSender,
      status: 'completed',
    });

    expect(getStreamsBySenderSpy).toHaveBeenNthCalledWith(
      1,
      ownAddress,
      { limit: undefined, cursor: undefined },
      { activeOnly: false },
    );
    expect(getStreamsBySenderSpy).toHaveBeenNthCalledWith(
      2,
      explicitSender,
      { limit: undefined, cursor: undefined },
      { activeOnly: false },
    );
  });
});
