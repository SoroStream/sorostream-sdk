/**
 * Round-trip tests for stream serialization at exact bigint boundaries (issue #1079).
 *
 * `serializeStream` / `deserializeStream` turn `deposit` and `flowRate` into
 * decimal strings so a stream can cross JSON or structured-clone boundaries.
 * These tests check that the values the contract actually allows, up to
 * i128::MAX, come back bit-for-bit identical, and never pass through a
 * lossy `Number` on the way.
 */

import { describe, it, expect } from 'vitest';
import { serializeStream, deserializeStream } from '../src/serialization.js';
import type { SerializedStream } from '../src/serialization.js';
import { serializeStreamToJSON, deserializeStreamFromJSON } from '../src/utils.js';
import type { PositiveFlowRate, StellarAddress, Stream } from '../src/types.js';

// Same constants the SDK's own boundary tests use
// (test/claimable_overflow.test.ts, test/stream_id_precision.test.ts, src/utils.ts).
const I128_MAX = (1n << 127n) - 1n;
const U64_MAX = (1n << 64n) - 1n;
const I64_MAX = (1n << 63n) - 1n;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER); // 2^53 - 1

const BOUNDARIES: ReadonlyArray<readonly [string, bigint]> = [
  ['1 (smallest positive flow rate)', 1n],
  ['Number.MAX_SAFE_INTEGER', MAX_SAFE],
  ['Number.MAX_SAFE_INTEGER + 1', MAX_SAFE + 1n],
  ['Number.MAX_SAFE_INTEGER + 2 (first value a double cannot hold)', MAX_SAFE + 2n],
  ['i64::MAX', I64_MAX],
  ['i64::MAX + 1', I64_MAX + 1n],
  ['u64::MAX', U64_MAX],
  ['u64::MAX + 1', U64_MAX + 1n],
  ['i128::MAX - 1', I128_MAX - 1n],
  ['i128::MAX', I128_MAX],
];

function makeStream(deposit: bigint, flowRate: bigint): Stream {
  return {
    id: '1079',
    sender: 'GSENDER' as StellarAddress,
    recipient: 'GRECIPIENT' as StellarAddress,
    token: 'GTOKEN' as StellarAddress,
    deposit,
    flowRate: flowRate as PositiveFlowRate,
    startTime: 1_700_000_000,
    endTime: 1_700_086_400,
    lastWithdrawTime: 1_700_000_000,
    status: 'Active',
    autoRenew: false,
  };
}

/** serializeStream -> JSON text -> JSON.parse -> deserializeStream. */
function viaJson(stream: Stream): Stream {
  return deserializeStream(JSON.parse(JSON.stringify(serializeStream(stream))) as SerializedStream);
}

describe('serializeStream / deserializeStream at bigint boundaries (issue #1079)', () => {
  describe.each(BOUNDARIES)('%s', (_label, value) => {
    it('serializes flowRate and deposit to their exact decimal strings', () => {
      const serialized = serializeStream(makeStream(value, value));

      expect(serialized.flowRate).toBe(value.toString());
      expect(serialized.deposit).toBe(value.toString());
      expect(typeof serialized.flowRate).toBe('string');
      expect(typeof serialized.deposit).toBe('string');
    });

    it('round-trips through serializeStream -> deserializeStream unchanged', () => {
      const original = makeStream(value, value);
      const restored = deserializeStream(serializeStream(original));

      expect(typeof restored.flowRate).toBe('bigint');
      expect(typeof restored.deposit).toBe('bigint');
      expect(restored.flowRate).toBe(value);
      expect(restored.deposit).toBe(value);
      expect(restored).toEqual(original);
    });

    it('round-trips through JSON.stringify / JSON.parse unchanged', () => {
      const original = makeStream(value, value);
      const json = JSON.stringify(serializeStream(original));
      const restored = deserializeStream(JSON.parse(json) as SerializedStream);

      // The value must travel as a JSON string, never as a JSON number,
      // which JSON.parse would round to the nearest double.
      expect(json).toContain(`"flowRate":"${value.toString()}"`);
      expect(json).toContain(`"deposit":"${value.toString()}"`);
      expect(restored.flowRate).toBe(value);
      expect(restored.deposit).toBe(value);
      expect(restored).toEqual(original);
    });

    it('round-trips through structuredClone unchanged', () => {
      const original = makeStream(value, value);
      const restored = deserializeStream(structuredClone(serializeStream(original)));

      expect(restored.flowRate).toBe(value);
      expect(restored.deposit).toBe(value);
    });

    it('round-trips through serializeStreamToJSON -> deserializeStreamFromJSON unchanged', () => {
      const original = makeStream(value, value);
      const restored = deserializeStreamFromJSON(serializeStreamToJSON(original));

      expect(restored.flowRate).toBe(value);
      expect(restored.deposit).toBe(value);
    });
  });

  it('keeps flowRate and deposit independent when only one sits at i128::MAX', () => {
    const maxRate = makeStream(1n, I128_MAX);
    const maxDeposit = makeStream(I128_MAX, 1n);

    const rateBack = viaJson(maxRate);
    const depositBack = viaJson(maxDeposit);

    expect(rateBack.flowRate).toBe(I128_MAX);
    expect(rateBack.deposit).toBe(1n);
    expect(depositBack.deposit).toBe(I128_MAX);
    expect(depositBack.flowRate).toBe(1n);
  });

  it('distinguishes neighbouring values a Number would collapse together', () => {
    // MAX_SAFE + 1 and MAX_SAFE + 2 are the same double; i128::MAX and
    // i128::MAX - 1 are too. A lossy path would make these pairs equal.
    const pairs: Array<[bigint, bigint]> = [
      [MAX_SAFE + 1n, MAX_SAFE + 2n],
      [U64_MAX, U64_MAX - 1n],
      [I128_MAX, I128_MAX - 1n],
    ];

    for (const [a, b] of pairs) {
      expect(Number(a)).toBe(Number(b)); // sanity: the doubles really do collide

      const backA = viaJson(makeStream(a, a));
      const backB = viaJson(makeStream(b, b));

      expect(backA.flowRate).toBe(a);
      expect(backB.flowRate).toBe(b);
      expect(backA.flowRate).not.toBe(backB.flowRate);
      expect(backA.deposit).not.toBe(backB.deposit);
    }
  });
});
