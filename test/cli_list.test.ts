import { describe, it, expect, vi } from 'vitest';
import { cmdList } from '../packages/cli/src/commands.js';
import { createKeypairAdapter } from '../packages/cli/src/wallet.js';
import type { RpcTransportAdapter } from '../src/transport.js';
import { Keypair, Account, nativeToScVal } from '@stellar/stellar-sdk';
import { SoroStreamClient } from '@sorostream/sdk';

describe('Issue #424: CLI tool list command', () => {
  const secret = Keypair.random().secret();
  const senderKey = Keypair.random().publicKey();
  const recipientKey = Keypair.random().publicKey();

  const mockTransport: RpcTransportAdapter = {
    getAccount: vi.fn().mockImplementation(async (addr: string) => new Account(addr, '1')),
    getHealth: vi.fn(),
    getLatestLedger: vi.fn(),
    getTransaction: vi.fn(),
    simulateTransaction: vi.fn().mockResolvedValue({
      result: {
        retval: nativeToScVal([
          {
            id: '1',
            sender: senderKey,
            recipient: recipientKey,
            token: 'GTOKEN',
            deposit: 1000n,
            flow_rate: 10n,
            start_time: 1000,
            end_time: 4102444800,
            auto_renew: false,
            status: ['Active'],
          },
        ]),
      },
    }),
    prepareTransaction: vi.fn(),
    sendTransaction: vi.fn(),
    getEvents: vi.fn(),
  };

  it('lists streams by sender', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await cmdList({
      network: 'testnet',
      contractId: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
      rpc: [],
      secret,
      transport: mockTransport,
      sender: senderKey,
      status: 'active',
      limit: 10,
    });

    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls[0][0];
    expect(output).toContain('"id": "1"');

    consoleSpy.mockRestore();
  });

  it('lists streams by recipient', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    await cmdList({
      network: 'testnet',
      contractId: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
      rpc: [],
      secret,
      transport: mockTransport,
      recipient: recipientKey,
      limit: 5,
    });

    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls[0][0];
    expect(output).toContain('"id": "1"');

    consoleSpy.mockRestore();
  });

  it('lists streams for the connected address when neither sender nor recipient is given', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const connectedKey = Keypair.fromSecret(secret).publicKey();

    await cmdList({
      network: 'testnet',
      contractId: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
      rpc: [],
      secret,
      transport: mockTransport,
      limit: 10,
    });

    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls[0][0];
    expect(output).toContain('"id": "1"');

    // The default path should query using the connected address derived from the wallet adapter.
    const simulateCall = mockTransport.simulateTransaction as ReturnType<typeof vi.fn>;
    expect(simulateCall).toHaveBeenCalled();
    const lastCallArgs = simulateCall.mock.calls[simulateCall.mock.calls.length - 1];
    expect(JSON.stringify(lastCallArgs)).toContain(connectedKey);

    consoleSpy.mockRestore();
  });
});

describe('Issue #1060: cmdList activeOnly filter parity between own-address and --sender branches', () => {
  const secret = Keypair.random().secret();
  const connectedKey = Keypair.fromSecret(secret).publicKey();
  const senderKey = Keypair.random().publicKey();
  const recipientKey = Keypair.random().publicKey();

  const makeTransport = () =>
    ({
      getAccount: vi.fn().mockImplementation(async (addr: string) => new Account(addr, '1')),
      getHealth: vi.fn(),
      getLatestLedger: vi.fn(),
      getTransaction: vi.fn(),
      simulateTransaction: vi.fn().mockResolvedValue({
        result: {
          retval: nativeToScVal([
            {
              id: '1',
              sender: senderKey,
              recipient: recipientKey,
              token: 'GTOKEN',
              deposit: 1000n,
              flow_rate: 10n,
              start_time: 1000,
              end_time: 4102444800,
              auto_renew: false,
            },
          ]),
        },
      }),
      prepareTransaction: vi.fn(),
      sendTransaction: vi.fn(),
      getEvents: vi.fn(),
    }) as unknown as RpcTransportAdapter;

  const baseOpts = (transport: RpcTransportAdapter) => ({
    network: 'testnet',
    contractId: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
    rpc: [],
    secret,
    transport,
    limit: 10,
  });

  // activeOnly is applied client-side, so assert on the filter handed to the SDK.
  const spy = vi.spyOn(SoroStreamClient.prototype, 'getStreamsBySender');
  const activeOnlyFromCall = (): boolean | undefined => spy.mock.calls.at(-1)?.[2]?.activeOnly;

  it('passes activeOnly=true to getStreamsBySender in the own-address branch when status is active', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const transport = makeTransport();

    await cmdList({ ...baseOpts(transport), status: 'active' });

    const simulateCall = transport.simulateTransaction as ReturnType<typeof vi.fn>;
    expect(simulateCall).toHaveBeenCalled();
    const lastCallArgs = simulateCall.mock.calls[simulateCall.mock.calls.length - 1];
    expect(JSON.stringify(lastCallArgs)).toContain(connectedKey);
    expect(activeOnlyFromCall()).toBe(true);

    consoleSpy.mockRestore();
  });

  it('passes activeOnly=false to getStreamsBySender in the own-address branch when status is omitted', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const transport = makeTransport();

    await cmdList({ ...baseOpts(transport) });

    const simulateCall = transport.simulateTransaction as ReturnType<typeof vi.fn>;
    expect(simulateCall).toHaveBeenCalled();
    const lastCallArgs = simulateCall.mock.calls[simulateCall.mock.calls.length - 1];
    expect(JSON.stringify(lastCallArgs)).toContain(connectedKey);
    expect(activeOnlyFromCall()).toBe(false);

    consoleSpy.mockRestore();
  });

  it('passes activeOnly=false to getStreamsBySender in the own-address branch when status is cancelled', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const transport = makeTransport();

    await cmdList({ ...baseOpts(transport), status: 'cancelled' });

    const simulateCall = transport.simulateTransaction as ReturnType<typeof vi.fn>;
    expect(simulateCall).toHaveBeenCalled();
    expect(activeOnlyFromCall()).toBe(false);

    consoleSpy.mockRestore();
  });

  it('passes the same activeOnly value in the explicit --sender branch as in the own-address branch', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    for (const status of ['active', undefined, 'cancelled'] as const) {
      const ownTransport = makeTransport();
      await cmdList({ ...baseOpts(ownTransport), ...(status ? { status } : {}) });
      const ownActiveOnly = activeOnlyFromCall(
        ownTransport.simulateTransaction as ReturnType<typeof vi.fn>,
      );

      const senderTransport = makeTransport();
      await cmdList({
        ...baseOpts(senderTransport),
        sender: senderKey,
        ...(status ? { status } : {}),
      });
      const senderActiveOnly = activeOnlyFromCall(
        senderTransport.simulateTransaction as ReturnType<typeof vi.fn>,
      );

      expect(ownActiveOnly).toBe(senderActiveOnly);
    }

    consoleSpy.mockRestore();
  });
});

describe('Issue #1047: createKeypairAdapter.signTransaction rejects malformed XDR', () => {
  it('throws a clear, actionable error for an invalid XDR string', async () => {
    const adapter = createKeypairAdapter(Keypair.random().secret());

    await expect(adapter.signTransaction('not-a-valid-xdr-string', 'testnet')).rejects.toThrow(
      /xdr|transaction|invalid|malformed/i,
    );
  });
});
