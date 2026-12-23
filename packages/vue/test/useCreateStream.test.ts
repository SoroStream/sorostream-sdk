/**
 * Tests for the Vue `useCreateStream` composable:
 *
 * #1162 — The Vue package ships its own copy of `validateCreateStreamParams`.
 *         It must reject the same invalid `CreateStreamParams` shapes as the
 *         React package's copy (issue #800), which mirrors the SDK core's
 *         create_stream validation. The parity matrix below runs every case
 *         through both implementations so the two cannot silently drift.
 *
 * #1163 — `reset()` clears `error` and `txResult` but intentionally leaves
 *         `loading` untouched when called while a `create()` is in flight;
 *         the in-flight request's own `finally` block owns `loading`.
 *
 * #1164 — `CreateStreamClientLike.createStream` may resolve to a
 *         `CreateStreamDryRunResult`; `txResult` must hold that dry-run shape
 *         verbatim, and callers must narrow on `dryRun` rather than assume
 *         `{ streamId, txHash }`.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { effectScope } from 'vue';

import { useCreateStream, validateCreateStreamParams } from '../src/useCreateStream.js';
import type { CreateStreamClientLike } from '../src/useCreateStream.js';
import {
  validateCreateStreamParams as reactValidateCreateStreamParams,
} from '../../react/src/useCreateStream.js';
import type { CreateStreamParams, CreateStreamDryRunResult } from '../../../src/types.js';
import { assertStellarAddress } from '../../../src/utils.js';

const RECIPIENT = assertStellarAddress('GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ');
const TOKEN = assertStellarAddress('CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T');

function valid(overrides: Partial<CreateStreamParams> = {}): CreateStreamParams {
  return {
    recipient: RECIPIENT,
    token: TOKEN,
    amount: 1_000_000n,
    durationSeconds: 3600,
    autoRenew: false,
    ...overrides,
  };
}

const scopes: Array<ReturnType<typeof effectScope>> = [];

function withScope<T>(fn: () => T): T {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(fn) as T;
}

afterEach(() => {
  while (scopes.length) scopes.pop()?.stop();
  vi.restoreAllMocks();
});

/** A promise whose resolution is controlled by the test. */
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
} {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Returns the thrown error message, or `null` if `fn` did not throw. */
function thrownMessage(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// #1162 — validateCreateStreamParams parity with the React package
// ─────────────────────────────────────────────────────────────────────────────

const INVALID_CASES: Array<[label: string, params: unknown, expected: RegExp]> = [
  ['null params', null, /must be a non-null object/],
  ['undefined params', undefined, /must be a non-null object/],
  ['primitive string params', 'bad', /must be a non-null object/],
  ['empty recipient', valid({ recipient: '' as typeof RECIPIENT }), /recipient is required/],
  [
    'whitespace recipient',
    valid({ recipient: '   ' as typeof RECIPIENT }),
    /recipient is required/,
  ],
  [
    'undefined recipient',
    valid({ recipient: undefined as unknown as typeof RECIPIENT }),
    /recipient is required/,
  ],
  [
    'numeric recipient',
    valid({ recipient: 12345 as unknown as typeof RECIPIENT }),
    /recipient is required/,
  ],
  ['empty token', valid({ token: '' as typeof TOKEN }), /token is required/],
  ['whitespace token', valid({ token: '   ' as typeof TOKEN }), /token is required/],
  ['undefined token', valid({ token: undefined as unknown as typeof TOKEN }), /token is required/],
  ['zero amount', valid({ amount: 0n }), /amount is required.*positive bigint/],
  ['negative amount', valid({ amount: -1n }), /amount is required.*positive bigint/],
  ['undefined amount', valid({ amount: undefined as unknown as bigint }), /amount is required/],
  ['string amount', valid({ amount: '1000000' as unknown as bigint }), /amount is required/],
  ['number amount', valid({ amount: 1000000 as unknown as bigint }), /amount is required/],
  ['NaN durationSeconds', valid({ durationSeconds: NaN }), /durationSeconds is required.*finite/],
  [
    'Infinity durationSeconds',
    valid({ durationSeconds: Infinity }),
    /durationSeconds is required.*finite/,
  ],
  [
    '-Infinity durationSeconds',
    valid({ durationSeconds: -Infinity }),
    /durationSeconds is required.*finite/,
  ],
  [
    'undefined durationSeconds',
    valid({ durationSeconds: undefined as unknown as number }),
    /durationSeconds is required/,
  ],
  [
    'string durationSeconds',
    valid({ durationSeconds: '3600' as unknown as number }),
    /durationSeconds is required/,
  ],
  [
    'undefined autoRenew',
    valid({ autoRenew: undefined as unknown as boolean }),
    /autoRenew is required/,
  ],
  ['string autoRenew', valid({ autoRenew: 'true' as unknown as boolean }), /autoRenew is required/],
  ['numeric autoRenew', valid({ autoRenew: 1 as unknown as boolean }), /autoRenew is required/],
  ['null autoRenew', valid({ autoRenew: null as unknown as boolean }), /autoRenew is required/],
];

const VALID_CASES: Array<[label: string, params: CreateStreamParams]> = [
  ['minimal valid params', valid()],
  ['autoRenew = true', valid({ autoRenew: true })],
  ['very large bigint amount', valid({ amount: BigInt('999999999999999999') })],
  ['durationSeconds = 1', valid({ durationSeconds: 1 })],
  ['one-year durationSeconds', valid({ durationSeconds: 365 * 24 * 3600 })],
  [
    'all optional fields set',
    valid({
      cliffSeconds: 600,
      checkDuplicate: false,
      skipAllowanceCheck: true,
      nonce: 'abc-123',
      namespace: 'payroll',
      tag: 'q4-2025',
    }),
  ],
];

describe('validateCreateStreamParams (vue) — parity with React package (#1162)', () => {
  it.each(INVALID_CASES)('rejects %s', (_label, params, expected) => {
    expect(() => validateCreateStreamParams(params as CreateStreamParams)).toThrow(expected);
  });

  it.each(INVALID_CASES)('rejects %s with the same message as React', (_label, params) => {
    const vueMsg = thrownMessage(() => validateCreateStreamParams(params as CreateStreamParams));
    const reactMsg = thrownMessage(() =>
      reactValidateCreateStreamParams(params as CreateStreamParams),
    );
    expect(vueMsg).not.toBeNull();
    expect(vueMsg).toBe(reactMsg);
  });

  it.each(VALID_CASES)('accepts %s (and so does the React validator)', (_label, params) => {
    expect(() => validateCreateStreamParams(params)).not.toThrow();
    expect(() => reactValidateCreateStreamParams(params)).not.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// #1163 — reset() called mid-request
// ─────────────────────────────────────────────────────────────────────────────

describe('useCreateStream reset() while a create() is in flight (#1163)', () => {
  it('clears error and txResult but leaves loading true until the request settles', async () => {
    const pending = deferred<{ streamId: string; txHash: string }>();
    const createStream = vi
      .fn()
      .mockResolvedValueOnce({ streamId: '1', txHash: 'tx-1' })
      .mockReturnValueOnce(pending.promise);
    const client: CreateStreamClientLike = { createStream };
    const result = withScope(() => useCreateStream(client));

    // Seed a prior txResult so there is something for reset() to clear.
    await result.create(valid());
    expect(result.txResult.value).toEqual({ streamId: '1', txHash: 'tx-1' });

    const inFlight = result.create(valid());
    expect(result.loading.value).toBe(true);

    result.reset();
    expect(result.error.value).toBeNull();
    expect(result.txResult.value).toBeNull();
    // reset() does not own `loading`: it stays true while the request is in flight.
    expect(result.loading.value).toBe(true);

    pending.resolve({ streamId: '2', txHash: 'tx-2' });
    await inFlight;

    // The in-flight request's own finally block clears loading, and its
    // success handler populates txResult after the reset.
    expect(result.loading.value).toBe(false);
    expect(result.txResult.value).toEqual({ streamId: '2', txHash: 'tx-2' });
    expect(result.error.value).toBeNull();
  });

  it('leaves loading true after reset() and lets a later failure set error', async () => {
    const pending = deferred<{ streamId: string; txHash: string }>();
    const client: CreateStreamClientLike = {
      createStream: vi.fn().mockReturnValue(pending.promise),
    };
    const result = withScope(() => useCreateStream(client));

    const inFlight = result.create(valid());
    expect(result.loading.value).toBe(true);

    result.reset();
    expect(result.loading.value).toBe(true);
    expect(result.error.value).toBeNull();
    expect(result.txResult.value).toBeNull();

    pending.reject(new Error('tx failed'));
    await expect(inFlight).rejects.toThrow('tx failed');

    expect(result.loading.value).toBe(false);
    expect(result.error.value?.message).toBe('tx failed');
    expect(result.txResult.value).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// #1164 — dry-run results
// ─────────────────────────────────────────────────────────────────────────────

describe('useCreateStream with a dry-run client (#1164)', () => {
  function dryRunResult(params: CreateStreamParams): CreateStreamDryRunResult {
    return {
      dryRun: true,
      simulated: true,
      expectedFee: '12345',
      minResourceFee: '6789',
      result: { ok: true },
      params,
    };
  }

  it('accepts a client whose createStream resolves to a CreateStreamDryRunResult', async () => {
    const params = valid();
    const dry = dryRunResult(params);
    const client: CreateStreamClientLike = {
      createStream: vi.fn().mockResolvedValue(dry),
    };
    const result = withScope(() => useCreateStream(client));

    const returned = await result.create(params);

    expect(returned).toBe(dry);
    expect(result.txResult.value).toEqual(dry);
    expect(result.loading.value).toBe(false);
    expect(result.error.value).toBeNull();
  });

  it('txResult holds the dry-run shape, with no streamId/txHash to read', async () => {
    const params = valid();
    const client: CreateStreamClientLike = {
      createStream: vi.fn().mockResolvedValue(dryRunResult(params)),
    };
    const result = withScope(() => useCreateStream(client));

    await result.create(params);
    const tx = result.txResult.value;

    expect(tx).not.toBeNull();
    expect(tx).not.toHaveProperty('txHash');
    expect(tx).not.toHaveProperty('streamId');

    // Callers must narrow on the `dryRun` discriminant before reading fields.
    if (tx && 'dryRun' in tx) {
      expect(tx.dryRun).toBe(true);
      expect(tx.simulated).toBe(true);
      expect(tx.expectedFee).toBe('12345');
      expect(tx.minResourceFee).toBe('6789');
      expect(tx.params).toEqual(params);
    } else {
      throw new Error('expected txResult to narrow to CreateStreamDryRunResult');
    }
  });

  it('narrows to the real transaction result when the client is not in dry-run mode', async () => {
    const client: CreateStreamClientLike = {
      createStream: vi.fn().mockResolvedValue({ streamId: '7', txHash: 'tx-7' }),
    };
    const result = withScope(() => useCreateStream(client));

    await result.create(valid());
    const tx = result.txResult.value;

    if (tx && !('dryRun' in tx)) {
      expect(tx.streamId).toBe('7');
      expect(tx.txHash).toBe('tx-7');
    } else {
      throw new Error('expected txResult to narrow to { streamId, txHash }');
    }
  });

  it('a later real result replaces an earlier dry-run result in txResult', async () => {
    const params = valid();
    const client: CreateStreamClientLike = {
      createStream: vi
        .fn()
        .mockResolvedValueOnce(dryRunResult(params))
        .mockResolvedValueOnce({ streamId: '8', txHash: 'tx-8' }),
    };
    const result = withScope(() => useCreateStream(client));

    await result.create(params);
    expect(result.txResult.value).toHaveProperty('dryRun', true);

    await result.create(params);
    expect(result.txResult.value).toEqual({ streamId: '8', txHash: 'tx-8' });
  });
});
