/**
 * Tests for issue #1162: Vue's validateCreateStreamParams (packages/vue/src/useCreateStream.ts)
 * mirrors the React package's boundary matrix (issue #800) and stays in sync
 * with core create_stream parameter validation so the two copies never drift apart.
 */
import { describe, it, expect } from 'vitest';

import { validateCreateStreamParams } from '../src/useCreateStream.js';
import { validateCreateStreamParams as reactValidateCreateStreamParams } from '../../react/src/useCreateStream.js';
import type { CreateStreamParams } from '../../../src/types.js';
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

describe('Vue validateCreateStreamParams (#1162) — happy path', () => {
  it('accepts a minimal, fully valid params object', () => {
    expect(() => validateCreateStreamParams(valid())).not.toThrow();
  });

  it('accepts autoRenew = true', () => {
    expect(() => validateCreateStreamParams(valid({ autoRenew: true }))).not.toThrow();
  });

  it('accepts a very large bigint amount', () => {
    expect(() =>
      validateCreateStreamParams(valid({ amount: BigInt('999999999999999999') })),
    ).not.toThrow();
  });

  it('accepts durationSeconds = 1 and large finite durations', () => {
    expect(() => validateCreateStreamParams(valid({ durationSeconds: 1 }))).not.toThrow();
    expect(() =>
      validateCreateStreamParams(valid({ durationSeconds: 365 * 24 * 3600 })),
    ).not.toThrow();
  });

  it('accepts params with all optional fields set', () => {
    expect(() =>
      validateCreateStreamParams(
        valid({
          cliffSeconds: 600,
          checkDuplicate: false,
          skipAllowanceCheck: true,
          nonce: 'abc-123',
          namespace: 'payroll',
          tag: 'q4-2025',
        }),
      ),
    ).not.toThrow();
  });
});

describe('Vue validateCreateStreamParams (#1162) — invalid input matrix', () => {
  const invalidCases: Array<{ label: string; input: unknown; pattern: RegExp }> = [
    { label: 'null params', input: null, pattern: /must be a non-null object/i },
    { label: 'undefined params', input: undefined, pattern: /must be a non-null object/i },
    { label: 'primitive string params', input: 'bad', pattern: /must be a non-null object/i },
    {
      label: 'empty recipient',
      input: valid({ recipient: '' as typeof RECIPIENT }),
      pattern: /recipient is required/i,
    },
    {
      label: 'whitespace-only recipient',
      input: valid({ recipient: '   ' as typeof RECIPIENT }),
      pattern: /recipient is required/i,
    },
    {
      label: 'undefined recipient',
      input: valid({ recipient: undefined as unknown as typeof RECIPIENT }),
      pattern: /recipient is required/i,
    },
    {
      label: 'numeric recipient',
      input: valid({ recipient: 12345 as unknown as typeof RECIPIENT }),
      pattern: /recipient is required/i,
    },
    {
      label: 'empty token',
      input: valid({ token: '' as typeof TOKEN }),
      pattern: /token is required/i,
    },
    {
      label: 'whitespace-only token',
      input: valid({ token: '   ' as typeof TOKEN }),
      pattern: /token is required/i,
    },
    {
      label: 'undefined token',
      input: valid({ token: undefined as unknown as typeof TOKEN }),
      pattern: /token is required/i,
    },
    {
      label: 'amount = 0n',
      input: valid({ amount: 0n }),
      pattern: /amount is required.*positive bigint/i,
    },
    {
      label: 'negative amount',
      input: valid({ amount: -1n }),
      pattern: /amount is required.*positive bigint/i,
    },
    {
      label: 'undefined amount',
      input: valid({ amount: undefined as unknown as bigint }),
      pattern: /amount is required/i,
    },
    {
      label: 'string amount',
      input: valid({ amount: '1000000' as unknown as bigint }),
      pattern: /amount is required/i,
    },
    {
      label: 'plain number amount',
      input: valid({ amount: 1000000 as unknown as bigint }),
      pattern: /amount is required/i,
    },
    {
      label: 'NaN durationSeconds',
      input: valid({ durationSeconds: NaN }),
      pattern: /durationSeconds is required.*finite number/i,
    },
    {
      label: 'Infinity durationSeconds',
      input: valid({ durationSeconds: Infinity }),
      pattern: /durationSeconds is required.*finite number/i,
    },
    {
      label: '-Infinity durationSeconds',
      input: valid({ durationSeconds: -Infinity }),
      pattern: /durationSeconds is required.*finite number/i,
    },
    {
      label: 'undefined durationSeconds',
      input: valid({ durationSeconds: undefined as unknown as number }),
      pattern: /durationSeconds is required/i,
    },
    {
      label: 'string durationSeconds',
      input: valid({ durationSeconds: '3600' as unknown as number }),
      pattern: /durationSeconds is required/i,
    },
    {
      label: 'undefined autoRenew',
      input: valid({ autoRenew: undefined as unknown as boolean }),
      pattern: /autoRenew is required/i,
    },
    {
      label: 'string autoRenew',
      input: valid({ autoRenew: 'true' as unknown as boolean }),
      pattern: /autoRenew is required/i,
    },
    {
      label: 'numeric autoRenew',
      input: valid({ autoRenew: 1 as unknown as boolean }),
      pattern: /autoRenew is required/i,
    },
    {
      label: 'null autoRenew',
      input: valid({ autoRenew: null as unknown as boolean }),
      pattern: /autoRenew is required/i,
    },
  ];

  for (const { label, input, pattern } of invalidCases) {
    it(`rejects ${label} identically to the React package validator`, () => {
      let vueError: Error | undefined;
      let reactError: Error | undefined;

      try {
        validateCreateStreamParams(input as CreateStreamParams);
      } catch (err) {
        vueError = err as Error;
      }

      try {
        reactValidateCreateStreamParams(input as CreateStreamParams);
      } catch (err) {
        reactError = err as Error;
      }

      expect(vueError).toBeInstanceOf(Error);
      expect(vueError?.message).toMatch(pattern);
      expect(reactError).toBeInstanceOf(Error);
      expect(vueError?.message).toBe(reactError?.message);
    });
  }
});
