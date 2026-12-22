import { describe, it, expect, vi, afterEach } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { SoroStreamClient } from '@sorostream/sdk';
import { cmdTopUp } from '../packages/cli/src/commands.js';

// Issue #1058: cmdTopUp converts `result.newEndTime` to an ISO string. The
// mocked client below returns exactly the SDK's documented `topUp()` type
// (`{ txHash: string; newEndTime: Date }`), plus an already-serialized string
// variant, and both must print the same output.

type TopUpResult = Awaited<ReturnType<SoroStreamClient['topUp']>>;

const opts = {
  network: 'testnet' as const,
  contractId: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM',
  rpc: [],
  secret: Keypair.random().secret(),
  amount: '12.5',
};

const NEW_END_TIME = new Date('2026-03-01T12:34:56.000Z');
const TX_HASH = 'a'.repeat(64);

async function runTopUp(result: TopUpResult) {
  const topUp = vi.spyOn(SoroStreamClient.prototype, 'topUp').mockResolvedValue(result);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  await cmdTopUp(opts, '42');

  expect(log).toHaveBeenCalledTimes(1);
  const output = JSON.parse(String(log.mock.calls[0]![0]));
  return { output, topUp };
}

describe('cmdTopUp newEndTime serialization (#1058)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serializes a Date newEndTime (the SDK-documented return type) to ISO-8601', async () => {
    const result: TopUpResult = { txHash: TX_HASH, newEndTime: NEW_END_TIME };
    const { output, topUp } = await runTopUp(result);

    expect(topUp).toHaveBeenCalledWith({ streamId: '42', amount: 125_000_000n });
    expect(output).toEqual({ txHash: TX_HASH, newEndTime: '2026-03-01T12:34:56.000Z' });
  });

  it('handles an already-string newEndTime identically to a Date', async () => {
    const fromDate = await runTopUp({ txHash: TX_HASH, newEndTime: NEW_END_TIME });
    vi.restoreAllMocks();

    const fromString = await runTopUp({
      txHash: TX_HASH,
      newEndTime: NEW_END_TIME.toISOString() as unknown as Date,
    });

    expect(fromString.output).toEqual(fromDate.output);
  });

  it('rejects an unparseable newEndTime with a descriptive error', async () => {
    vi.spyOn(SoroStreamClient.prototype, 'topUp').mockResolvedValue({
      txHash: TX_HASH,
      newEndTime: 'not-a-date' as unknown as Date,
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});

    await expect(cmdTopUp(opts, '42')).rejects.toThrow(/Invalid newEndTime/);
  });
});
