/**
 * Tests for issue #214: optional GraphQL resolver helpers for SDK stream
 * data types, exported from the `@sorostream/sdk/graphql` sub-path.
 */
import { describe, it, expect } from 'vitest';
import { buildSchema, graphql, GraphQLScalarType } from 'graphql';
import {
  StreamTypeDefs,
  bigIntScalarConfig,
  toStreamDelegationResolverResult,
  toStreamResolverResult,
} from '../src/graphql.js';
import type { Stream } from '../src/types.js';

const sampleStream: Stream = {
  id: '1',
  sender: 'GSENDER',
  recipient: 'GRECIPIENT',
  token: 'GTOKEN',
  deposit: 1_000_000_000n,
  flowRate: 1_000n,
  startTime: 1_700_000_000,
  endTime: 1_700_003_600,
  lastWithdrawTime: 1_700_000_000,
  status: 'Active',
  autoRenew: false,
};

describe('StreamTypeDefs', () => {
  it('is a usable StreamType definition string', () => {
    expect(StreamTypeDefs).toContain('type Stream');
    expect(StreamTypeDefs).toContain('scalar BigInt');
  });

  it('compiles as valid GraphQL SDL alongside a Query type', () => {
    const schema = buildSchema(`
      ${StreamTypeDefs}
      type Query {
        stream: Stream
      }
    `);
    expect(schema.getType('Stream')).toBeDefined();
    expect(schema.getType('BigInt')).toBeDefined();
  });
});

describe('bigIntScalarConfig', () => {
  it('is defined and documented', () => {
    expect(bigIntScalarConfig.name).toBe('BigInt');
    expect(bigIntScalarConfig.description).toBeTruthy();
  });

  it('serializes bigint values to strings', () => {
    expect(bigIntScalarConfig.serialize(1_000_000_000n)).toBe('1000000000');
  });

  it('parses string/number values back to bigint', () => {
    expect(bigIntScalarConfig.parseValue('1000000000')).toBe(1_000_000_000n);
    expect(bigIntScalarConfig.parseValue(42)).toBe(42n);
  });

  it('round-trips amounts near Number.MAX_SAFE_INTEGER without precision loss', () => {
    const justAboveSafe = BigInt(Number.MAX_SAFE_INTEGER) + 1n;
    const serialized = bigIntScalarConfig.serialize(justAboveSafe);
    const parsed = bigIntScalarConfig.parseValue(serialized);
    expect(typeof parsed).toBe('bigint');
    expect(parsed).toBe(justAboveSafe);

    const huge = 123_456_789_012_345_678_901_234_567_890n;
    const serializedHuge = bigIntScalarConfig.serialize(huge);
    const parsedHuge = bigIntScalarConfig.parseValue(serializedHuge);
    expect(typeof parsedHuge).toBe('bigint');
    expect(parsedHuge).toBe(huge);
  });

  it('parses string and int literals', () => {
    expect(bigIntScalarConfig.parseLiteral({ kind: 'StringValue', value: '500' })).toBe(500n);
    expect(bigIntScalarConfig.parseLiteral({ kind: 'IntValue', value: '500' })).toBe(500n);
  });

  it('rejects unsupported literal kinds', () => {
    expect(() => bigIntScalarConfig.parseLiteral({ kind: 'BooleanValue', value: 'true' })).toThrow(
      TypeError,
    );
  });
});

describe('toStreamResolverResult', () => {
  it('returns a plain object matching the Stream fields, without toJSON', () => {
    const result = toStreamResolverResult(sampleStream);
    expect(result.id).toBe('1');
    expect(result.deposit).toBe(1_000_000_000n);
    expect((result as Partial<Stream>).toJSON).toBeUndefined();
  });
});

describe('toStreamDelegationResolverResult', () => {
  it('returns the active delegate and ordered delegation history', () => {
    expect(toStreamDelegationResolverResult('GDELEGATE', ['GDELEGATE_OLD', 'GDELEGATE'])).toEqual({
      currentDelegate: 'GDELEGATE',
      delegationHistory: ['GDELEGATE_OLD', 'GDELEGATE'],
    });
  });

  it('represents a stream without an active delegate', () => {
    expect(toStreamDelegationResolverResult(undefined)).toEqual({
      currentDelegate: null,
      delegationHistory: [],
    });
  });

  it('returns explicit null/empty delegation fields for a stream that was never delegated', () => {
    const result = toStreamDelegationResolverResult(undefined, []);

    expect(result).toEqual({
      currentDelegate: null,
      delegationHistory: [],
    });
    // Delegation-specific fields must be explicitly null/empty, never undefined.
    expect(result.currentDelegate).toBeNull();
    expect(result.currentDelegate).not.toBeUndefined();
    expect(Array.isArray(result.delegationHistory)).toBe(true);
    expect(result.delegationHistory).toEqual([]);
    expect(result.delegationHistory).not.toBeUndefined();
  });

  it('stays consistent with toStreamResolverResult for non-delegated fields', () => {
    const streamResult = toStreamResolverResult(sampleStream);
    const delegationResult = toStreamDelegationResolverResult(undefined, []);

    // The base resolver result carries no delegation-specific fields at all.
    expect('currentDelegate' in streamResult).toBe(false);
    expect('delegationHistory' in streamResult).toBe(false);
    expect(Object.values(streamResult)).not.toContain(undefined);

    // The delegation result's fields are always defined (null or array).
    expect(delegationResult.currentDelegate).toBeNull();
    expect(delegationResult.delegationHistory).toEqual([]);
    expect(Object.values(delegationResult)).not.toContain(undefined);
  });
});

describe('resolver return types execute against a real GraphQL schema', () => {
  it('resolves a Stream query end-to-end, including BigInt scalar serialization', async () => {
    const schema = buildSchema(`
      ${StreamTypeDefs}
      type Query {
        stream: Stream
      }
    `);

    // Attach our framework-agnostic scalar config the same way a consumer's
    // Apollo/graphql-yoga server would.
    const bigIntType = schema.getType('BigInt');
    expect(bigIntType).toBeInstanceOf(GraphQLScalarType);
    Object.assign(bigIntType as GraphQLScalarType, bigIntScalarConfig);

    const result = await graphql({
      schema,
      source: `query { stream { id deposit flowRate status } }`,
      rootValue: {
        stream: () => toStreamResolverResult(sampleStream),
      },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({
      stream: {
        id: '1',
        deposit: '1000000000',
        flowRate: '1000',
        status: 'Active',
      },
    });
  });
});
