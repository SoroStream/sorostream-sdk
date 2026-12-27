import { describe, it, expect } from 'vitest';
import { Contract, Keypair, StrKey } from '@stellar/stellar-sdk';
import { createContractEncoder } from '../src/contractEncoders.js';

/** #1080: every encoder method produces identical v1 and v2 output (see #976). */
describe('V1Encoder and V2Encoder produce identical output for every method (#1080)', () => {
  const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));
  const contract = new Contract(contractId);
  const v1 = createContractEncoder(contract, 'v1');
  const v2 = createContractEncoder(contract, 'v2');

  const A = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1)).publicKey();
  const B = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 2)).publicKey();
  const C = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 3)).publicKey();
  const TOKEN = StrKey.encodeContract(Buffer.alloc(32, 9));

  const calls: Record<string, (e: ReturnType<typeof createContractEncoder>) => unknown> = {
    createStream: (e) =>
      e.createStream(A, {
        recipient: B,
        token: TOKEN,
        amount: 1000n,
        durationSeconds: 60,
        autoRenew: false,
      } as never),
    withdraw: (e) => e.withdraw('1', B),
    cancelStream: (e) => e.cancelStream('1', A),
    topUp: (e) => e.topUp('1', A, 50n),
    updateFlowRate: (e) => e.updateFlowRate('1', A, 5n),
    setOperator: (e) => e.setOperator('1', A, B, true),
    operatorCancelStream: (e) => e.operatorCancelStream('1', B),
    operatorTopUp: (e) => e.operatorTopUp('1', B, 50n),
    splitStream: (e) =>
      e.splitStream(A, {
        streamId: '1',
        ratioNumerator: 70,
        ratioDenominator: 100,
        recipientA: B,
        recipientB: C,
      } as never),
    transferStream: (e) => e.transferStream('1', A, B),
    pauseStream: (e) => e.pauseStream('1', A),
    resumeStream: (e) => e.resumeStream('1', A),
    addDelegate: (e) => e.addDelegate(A, B),
    revokeDelegate: (e) => e.revokeDelegate(A, B),
    lockStream: (e) => e.lockStream('1', A, 1_700_000_000),
  };

  const xdrOf = (op: unknown) => (op as { toXDR(f: 'base64'): string }).toXDR('base64');

  for (const [name, call] of Object.entries(calls)) {
    it(`${name} encodes the same for v1 and v2`, () => {
      expect(xdrOf(call(v2))).toBe(xdrOf(call(v1)));
    });
  }

  it('covers every method on the encoder interface', () => {
    const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(v1)).filter(
      (m) => m !== 'constructor',
    );
    expect(Object.keys(calls).sort()).toEqual(methods.sort());
  });
});
