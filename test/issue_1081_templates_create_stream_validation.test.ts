/**
 * Issue #1081: built-in templates must produce parameter sets that pass the
 * SDK's own createStream validation path without modification, closing the
 * loop on #954's non-negative days/years gap.
 */
import { describe, it, expect, vi } from 'vitest';
import { Account } from '@stellar/stellar-sdk';
import { SoroStreamClient } from '../src/SoroStreamClient.js';
import { templates } from '../src/templates.js';
import type { CreateStreamParams, WalletAdapter } from '../src/types.js';

const VALID_CONTRACT = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';
const VALID_SENDER = 'GDDZFLD7ZQTSSDLWEMSD6UML2MTU4KKNCH765GZOVHAYKZNRJMWV4GMF';
const VALID_RECIPIENT = 'GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ';

function makeAdapter(): WalletAdapter {
  return {
    getPublicKey: vi.fn().mockResolvedValue(VALID_SENDER),
    signTransaction: vi.fn().mockResolvedValue('signed_xdr'),
    isConnected: vi.fn().mockResolvedValue(true),
  };
}

function setupClient() {
  const client = new SoroStreamClient({
    network: 'testnet',
    contractId: VALID_CONTRACT,
    walletAdapter: makeAdapter(),
    skipPeerCheck: true,
  });

  (client as any).server.getLatestLedger = vi.fn().mockResolvedValue({
    id: 'ledger-1',
    sequence: 1,
    protocolVersion: '21',
    lastLedgerCloseTime: 1_700_000_000,
  });
  (client as any).server.getAccount = vi
    .fn()
    .mockImplementation(async (id: string) => new Account(id, '0'));
  (client as any).server.simulateTransaction = vi.fn().mockResolvedValue({
    result: { retval: undefined },
    latestLedger: 1,
    transactionData: {},
    minResourceFee: '100',
  });

  return client;
}

const BASE = {
  recipient: VALID_RECIPIENT,
  token: VALID_CONTRACT,
  amount: 1_000_000n,
  autoRenew: false,
  skipAllowanceCheck: true,
} as const;

async function expectAcceptedByCreateStream(params: CreateStreamParams) {
  const client = setupClient();
  const result = await client.createStream(params, undefined, { dryRun: true });

  expect(result).toMatchObject({ dryRun: true, simulated: true });
  // The real validation path ran: both parties were looked up and the encoded
  // create_stream operation was simulated.
  expect((client as any).server.getAccount).toHaveBeenCalledWith(VALID_RECIPIENT);
  expect((client as any).server.getAccount).toHaveBeenCalledWith(VALID_SENDER);
  expect((client as any).server.simulateTransaction).toHaveBeenCalled();
  return result;
}

describe('Issue #1081: built-in templates pass createStream validation unchanged', () => {
  it('accepts the fixed-duration payroll templates', async () => {
    const cases: Array<[string, CreateStreamParams, number]> = [
      ['weekly', templates.weekly(BASE), 7 * 86_400],
      ['biweeklyPayroll', templates.biweeklyPayroll(BASE), 14 * 86_400],
      ['monthly', templates.monthly(BASE), 30 * 86_400],
    ];

    for (const [name, params, expectedDuration] of cases) {
      expect(params.durationSeconds, name).toBe(expectedDuration);
      expect(Number.isSafeInteger(params.durationSeconds), name).toBe(true);
      await expectAcceptedByCreateStream(params);
    }
  });

  it('accepts templates.custom with positive day values', async () => {
    for (const days of [1, 10, 30, 90]) {
      const params = templates.custom({ ...BASE, days });
      expect(params.durationSeconds).toBe(days * 86_400);
      await expectAcceptedByCreateStream(params);
    }
  });

  it('accepts templates.vesting with positive year values', async () => {
    for (const years of [1, 4]) {
      const params = templates.vesting({ ...BASE, years });
      expect(params.durationSeconds).toBe(years * 365 * 86_400);
      await expectAcceptedByCreateStream(params);
    }
  });

  it('accepts templates.minAmountStream with conditional token-type amounts', async () => {
    const native = templates.minAmountStream({
      ...BASE,
      durationSeconds: 30 * 86_400,
      tokenType: 'native',
      amount: (ctx) => 10n ** BigInt(ctx.decimals) / 2n,
    });
    const stable = templates.minAmountStream({
      ...BASE,
      durationSeconds: 30 * 86_400,
      tokenType: 'stablecoin',
      decimals: 6,
      amount: (ctx) => 10n ** BigInt(ctx.decimals),
    });

    expect(native.amount).toBe(5_000_000n);
    expect(stable.amount).toBe(1_000_000n);
    await expectAcceptedByCreateStream(native);
    await expectAcceptedByCreateStream(stable);
  });

  it('rejects non-positive or non-finite days/years before createStream is called', () => {
    for (const days of [-1, 0, NaN, Infinity]) {
      expect(() => templates.custom({ ...BASE, days })).toThrow(RangeError);
    }
    for (const years of [-2, 0, NaN, Infinity]) {
      expect(() => templates.vesting({ ...BASE, years })).toThrow(RangeError);
    }
  });
});
