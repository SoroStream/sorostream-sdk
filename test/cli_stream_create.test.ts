import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { RpcTransportAdapter } from '../src/transport.js';
import { Keypair, Account, TransactionBuilder, nativeToScVal } from '@stellar/stellar-sdk';

import { cmdStreamCreate, resolveCreateParams } from '../packages/cli/src/commands.js';
import type { StreamCreateOptions } from '../packages/cli/src/commands.js';

const CONTRACT = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';
const RECIPIENT = 'GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ';
const TOKEN = 'CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T';

const SENDER_KP = Keypair.random();
const NETWORK_PASSPHRASE = 'Test SoroStream Network December 2024';

function baseOptions(overrides: Partial<StreamCreateOptions> = {}): StreamCreateOptions {
  return {
    network: 'testnet',
    contractId: CONTRACT,
    rpc: [],
    secret: SENDER_KP.secret(),
    ...overrides,
  };
}

/**
 * The contract's `get_streams_by_sender` returns a vec of stream structs
 * with snake_case fields; `SoroStreamClient.getStreamsBySender` decodes this
 * via `scValToNative` + `nativeToStream`. `createStream`'s post-submission
 * flow calls `getStreamsBySender` to discover the newly-created stream's ID,
 * so the generic simulation mock needs a retval shaped like that response
 * (every other simulated call, e.g. token-contract validation, only checks
 * for the *absence* of an `error` field and ignores this retval).
 */
function makeStreamsBySenderRetval(sender: string) {
  return nativeToScVal([
    {
      id: 1n,
      sender,
      recipient: RECIPIENT,
      token: TOKEN,
      deposit: 100_000_000n,
      flow_rate: 100n,
      start_time: 1000,
      end_time: 2000,
      last_withdraw_time: 1000,
      status: 'Active',
      auto_renew: false,
    },
  ]);
}

function makeTransport(): RpcTransportAdapter {
  return {
    getAccount: vi.fn().mockImplementation(async (addr: string) => new Account(addr, '1')),
    getHealth: vi.fn(),
    getLatestLedger: vi.fn(),
    getTransaction: vi.fn().mockResolvedValue({ status: 'SUCCESS', hash: 'tx-abc' }),
    simulateTransaction: vi.fn().mockImplementation(async () => ({
      id: 'sim',
      minResourceFee: '100',
      events: [],
      transactionData: {},
      result: { retval: makeStreamsBySenderRetval(SENDER_KP.publicKey()) },
    })),
    prepareTransaction: vi.fn().mockImplementation(async (tx: any) => tx),
    sendTransaction: vi.fn().mockResolvedValue({ hash: 'tx-abc', successful: true }),
    getEvents: vi.fn(),
  };
}

vi.mock('node:readline', () => {
  const answers: string[] = [];
  return {
    createInterface: () => ({
      question: (_q: string, cb: (a: string) => void) => {
        const answer = answers.shift() ?? '';
        cb(answer);
      },
      close: () => {},
      on: () => {},
    }),
    __setAnswers: (a: string[]) => {
      answers.length = 0;
      answers.push(...a);
    },
  };
});

describe('stream create — resolveCreateParams', () => {
  it('reads all params from flags when --json is set', async () => {
    const params = await resolveCreateParams(
      baseOptions({
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: 3600,
        autoRenew: true,
      }),
    );

    expect(params).toEqual({
      recipient: RECIPIENT,
      token: TOKEN,
      amount: '100.50',
      duration: 3600,
      autoRenew: true,
    });
  });

  it('throws when --json is set but a required flag is missing', async () => {
    await expect(
      resolveCreateParams(
        baseOptions({
          json: true,
          recipient: RECIPIENT,
          token: TOKEN,
          amount: '100.50',
          // duration intentionally missing
        }),
      ),
    ).rejects.toThrow(/--json requires/);
  });

  it('throws on a non-numeric duration', async () => {
    await expect(
      resolveCreateParams(
        baseOptions({
          json: true,
          recipient: RECIPIENT,
          token: TOKEN,
          amount: '100.50',
          duration: 'not-a-number' as unknown as number,
        }),
      ),
    ).rejects.toThrow(/invalid duration/);
  });

  it('rejects NaN-parsing and non-positive durations with the same clear error format', async () => {
    const makeOptions = (duration: string) =>
      baseOptions({
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: duration as unknown as number,
      });

    const nanError = await resolveCreateParams(makeOptions('abc')).catch((e) => e as Error);
    const zeroError = await resolveCreateParams(makeOptions('0')).catch((e) => e as Error);
    const negativeError = await resolveCreateParams(makeOptions('-5')).catch((e) => e as Error);

    for (const err of [nanError, zeroError, negativeError]) {
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toMatch(/invalid duration/i);
      expect(err.message).not.toContain('NaN');
    }

    // All three share one format; only the quoted input differs.
    const format = (e: Error) => e.message.replace(/"[^"]*"/, '""');
    expect(format(nanError)).toBe(format(zeroError));
    expect(format(nanError)).toBe(format(negativeError));
  });
});

describe('stream create — cmdStreamCreate', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  it('--json submits non-interactively and prints stream id + tx hash', async () => {
    const transport = makeTransport();
    const spy = vi
      .spyOn(transport, 'sendTransaction')
      .mockResolvedValue({ hash: 'tx-abc', successful: true });

    await cmdStreamCreate(
      baseOptions({
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: 3600,
        autoRenew: false,
        transport,
      }),
    );

    expect(spy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls[0][0];
    const parsed = JSON.parse(output);
    expect(parsed.streamId).toBeTruthy();
    expect(parsed.txHash).toBe('tx-abc');
  });

  it('never logs the resolved secret while executing a write command', async () => {
    const secret = SENDER_KP.secret();
    const transport = makeTransport();
    const sendSpy = vi
      .spyOn(transport, 'sendTransaction')
      .mockResolvedValue({ hash: 'tx-secret-check', successful: true });
    const diagnosticSpies = [
      vi.spyOn(console, 'debug').mockImplementation(() => {}),
      vi.spyOn(console, 'info').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'error').mockImplementation(() => {}),
    ];

    await cmdStreamCreate(
      baseOptions({
        secret,
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: 3600,
        autoRenew: false,
        transport,
      }),
    );

    const capturedOutput = JSON.stringify([
      ...consoleSpy.mock.calls,
      ...diagnosticSpies.flatMap((spy) => spy.mock.calls),
    ]);
    expect(sendSpy).toHaveBeenCalled();
    expect(capturedOutput).not.toContain(secret);
  });

  it('prompts interactively when --json is absent', async () => {
    const rl = await import('node:readline');
    rl.__setAnswers([RECIPIENT, TOKEN, '50', '7200']);

    const transport = makeTransport();
    const spy = vi
      .spyOn(transport, 'sendTransaction')
      .mockResolvedValue({ hash: 'tx-interactive', successful: true });

    await cmdStreamCreate(
      baseOptions({
        recipient: undefined,
        token: undefined,
        amount: undefined,
        duration: undefined,
        transport,
      }),
    );

    expect(spy).toHaveBeenCalled();
    const parsed = JSON.parse(consoleSpy.mock.calls[0][0]);
    expect(parsed.streamId).toBeTruthy();
    expect(parsed.txHash).toBe('tx-interactive');
  });

  it('rejects a malformed transport object before any RPC call is made', async () => {
    const malformed = {} as unknown as RpcTransportAdapter;

    await expect(
      cmdStreamCreate(
        baseOptions({
          json: true,
          recipient: RECIPIENT,
          token: TOKEN,
          amount: '100.50',
          duration: 3600,
          autoRenew: false,
          transport: malformed,
        }),
      ),
    ).rejects.toThrow(/transport/i);

    // The command must fail early — nothing should have been logged as a
    // successful stream creation.
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it('names the missing transport members in the validation error', async () => {
    const partial = {
      getAccount: vi.fn(),
      getHealth: vi.fn(),
    } as unknown as RpcTransportAdapter;

    const err = await cmdStreamCreate(
      baseOptions({
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: 3600,
        autoRenew: false,
        transport: partial,
      }),
    ).catch((e) => e as Error);

    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/transport/i);
    // At least one of the missing adapter methods should be named.
    expect(err.message).toMatch(/simulateTransaction|sendTransaction|prepareTransaction/);
  });

  it('rejects a non-object transport value with a clear error', async () => {
    const err = await cmdStreamCreate(
      baseOptions({
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: 3600,
        autoRenew: false,
        transport: 'not-a-transport' as unknown as RpcTransportAdapter,
      }),
    ).catch((e) => e as Error);

    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/transport/i);
  });

  it('passes a valid RpcTransportAdapter through to the client', async () => {
    const transport = makeTransport();
    const sendSpy = vi
      .spyOn(transport, 'sendTransaction')
      .mockResolvedValue({ hash: 'tx-valid-transport', successful: true });

    await cmdStreamCreate(
      baseOptions({
        json: true,
        recipient: RECIPIENT,
        token: TOKEN,
        amount: '100.50',
        duration: 3600,
        autoRenew: false,
        transport,
      }),
    );

    expect(sendSpy).toHaveBeenCalled();
    const parsed = JSON.parse(consoleSpy.mock.calls[0][0]);
    expect(parsed.streamId).toBeTruthy();
    expect(parsed.txHash).toBe('tx-valid-transport');
  });
});
