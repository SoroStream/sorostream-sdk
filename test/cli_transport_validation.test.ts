import { describe, it, expect, vi } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import type { RpcTransportAdapter } from '../src/transport.js';
import {
  assertValidRpcTransport,
  cmdGet,
  cmdList,
  type GlobalOptions,
} from '../packages/cli/src/commands.js';

const CONTRACT_ID = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';

function makeValidTransport(): RpcTransportAdapter {
  return {
    getAccount: vi.fn(),
    getHealth: vi.fn(),
    getLatestLedger: vi.fn(),
    getTransaction: vi.fn(),
    simulateTransaction: vi.fn(),
    prepareTransaction: vi.fn(),
    sendTransaction: vi.fn(),
    getEvents: vi.fn(),
  };
}

describe('CLI createClient RpcTransportAdapter validation (issue #1059)', () => {
  const secret = Keypair.random().secret();

  it('rejects a malformed transport object early with missing method names', async () => {
    const partialTransport = {
      getAccount: vi.fn(),
      getHealth: vi.fn(),
    };

    await expect(
      cmdGet(
        {
          network: 'testnet',
          contractId: CONTRACT_ID,
          rpc: [],
          secret,
          transport: partialTransport as unknown as GlobalOptions['transport'],
        },
        'stream-1',
      ),
    ).rejects.toThrow(/missing required RpcTransportAdapter method\(s\):.*simulateTransaction/i);
  });

  it('rejects null or primitive transport values with a TypeError', async () => {
    await expect(
      cmdList({
        network: 'testnet',
        contractId: CONTRACT_ID,
        rpc: [],
        secret,
        transport: null as unknown as GlobalOptions['transport'],
      }),
    ).rejects.toThrow(TypeError);

    expect(() => assertValidRpcTransport('not-an-object')).toThrow(
      /expected an RpcTransportAdapter object, received string/i,
    );
  });

  it('rejects a transport with a non-function init property', () => {
    const badInit = { ...makeValidTransport(), init: 'invalid' };
    expect(() => assertValidRpcTransport(badInit)).toThrow(
      /optional init hook must be a function/i,
    );
  });

  it('accepts a transport implementing all required RpcTransportAdapter methods', () => {
    expect(() => assertValidRpcTransport(makeValidTransport())).not.toThrow();
    expect(() => assertValidRpcTransport({ ...makeValidTransport(), init: vi.fn() })).not.toThrow();
  });
});
