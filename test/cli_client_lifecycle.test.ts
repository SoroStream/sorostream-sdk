import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';

const constructedClients: Array<{ id: number; config: unknown }> = [];
let nextClientId = 1;

vi.mock('@sorostream/sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@sorostream/sdk')>();
  class TrackingSoroStreamClient {
    readonly id: number;
    constructor(config: unknown) {
      this.id = nextClientId++;
      constructedClients.push({ id: this.id, config });
    }
    async getStream(streamId: string) {
      return { id: streamId, clientInstanceId: this.id };
    }
    async getClaimable() {
      return 100n;
    }
  }
  return {
    ...actual,
    SoroStreamClient: TrackingSoroStreamClient,
  };
});

import { cmdGet, cmdClaimable, type GlobalOptions } from '../packages/cli/src/commands.js';

describe('CLI command handler SoroStreamClient lifecycle (#1155)', () => {
  const secret = Keypair.random().secret();
  const baseOpts: GlobalOptions = {
    network: 'testnet',
    contractId: 'CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T',
    rpc: ['https://soroban-testnet.stellar.org'],
    secret,
    output: 'json',
  };

  beforeEach(() => {
    constructedClients.length = 0;
    nextClientId = 1;
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('constructs a fresh, unshared SoroStreamClient instance for each sequential command invocation', async () => {
    await cmdGet(baseOpts, 'stream-1');
    await cmdClaimable(baseOpts, 'stream-1');
    await cmdGet(
      { ...baseOpts, rpc: ['https://rpc-2.example.org'] },
      'stream-2',
    );

    expect(constructedClients).toHaveLength(3);
    expect(constructedClients.map((c) => c.id)).toEqual([1, 2, 3]);
    expect((constructedClients[0].config as { rpcUrl?: string }).rpcUrl).toBe(
      'https://soroban-testnet.stellar.org',
    );
    expect((constructedClients[2].config as { rpcUrl?: string }).rpcUrl).toBe(
      'https://rpc-2.example.org',
    );
  });
});
