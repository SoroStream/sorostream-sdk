import { describe, it, expect, vi } from 'vitest';
import { Memo, MemoNone } from '@stellar/stellar-sdk';
import { encodeMemo, encodeMemoHash, decodeMemo } from '../src/memo.js';
import { SoroStreamMemoError } from '../src/errors.js';

describe('encodeMemo', () => {
  it('encodes a short text memo', () => {
    const memo = encodeMemo('invoice-4821');
    expect(memo.type).toBe('text');
    expect(memo.value).toBe('invoice-4821');
  });

  it('accepts text at exactly the 28-byte limit', () => {
    const text = 'a'.repeat(28);
    const memo = encodeMemo(text);
    expect(memo.value).toBe(text);
  });

  it('throws SoroStreamMemoError for text over 28 bytes', () => {
    const text = 'a'.repeat(29);
    expect(() => encodeMemo(text)).toThrow(SoroStreamMemoError);
  });

  it('counts UTF-8 byte length, not character length', () => {
    // Each "€" is 3 bytes in UTF-8, so 10 of them is 30 bytes — over the limit.
    expect(() => encodeMemo('€'.repeat(10))).toThrow(SoroStreamMemoError);
  });
});

describe('encodeMemoHash', () => {
  it('encodes a 32-byte input unchanged', () => {
    const data = new Uint8Array(32).fill(7);
    const memo = encodeMemoHash(data);
    expect(memo.type).toBe('hash');
    const val = memo.value as Uint8Array;
    expect(val.length).toBe(32);
    for (const byte of val) expect(byte).toBe(7);
  });

  it('throws SoroStreamMemoError for a 31-byte input', () => {
    const data = new Uint8Array(31).fill(7);
    expect(() => encodeMemoHash(data)).toThrow(SoroStreamMemoError);
  });

  it('throws SoroStreamMemoError for a 33-byte input', () => {
    const data = new Uint8Array(33).fill(7);
    expect(() => encodeMemoHash(data)).toThrow(SoroStreamMemoError);
  });
});

describe('decodeMemo', () => {
  it('returns null for a no-memo transaction', () => {
    expect(decodeMemo(Memo.none())).toBeNull();
  });

  it('returns an empty string (not null) for an empty text memo', () => {
    const decoded = decodeMemo(Memo.text(''));
    expect(decoded).toBe('');
    expect(decoded).not.toBeNull();
  });

  it('decodes a text memo', () => {
    expect(decodeMemo(Memo.text('hello'))).toBe('hello');
  });

  it('decodes an id memo', () => {
    expect(decodeMemo(Memo.id('12345'))).toBe('12345');
  });

  it('decodes a hash memo as a Uint8Array', () => {
    const data = Buffer.alloc(32, 1);
    const decoded = decodeMemo(Memo.hash(data));
    expect(decoded).toBeInstanceOf(Uint8Array);
    expect((decoded as Uint8Array).length).toBe(32);
    // Every byte should be 0x01
    for (const byte of decoded as Uint8Array) {
      expect(byte).toBe(1);
    }
  });

  it('decodes a return memo as a Uint8Array', () => {
    const data = Buffer.alloc(32, 2);
    const decoded = decodeMemo(Memo.return(data));
    expect(decoded).toBeInstanceOf(Uint8Array);
    expect((decoded as Uint8Array).length).toBe(32);
    for (const byte of decoded as Uint8Array) {
      expect(byte).toBe(2);
    }
  });

  it('round-trips a memo produced by encodeMemo', () => {
    const memo = encodeMemo('round-trip');
    expect(decodeMemo(memo)).toBe('round-trip');
  });

  it('round-trips a memo produced by encodeMemoHash', () => {
    const data = new Uint8Array(32).fill(9);
    const memo = encodeMemoHash(data);
    const decoded = decodeMemo(memo) as Uint8Array;
    expect(decoded).toBeInstanceOf(Uint8Array);
    expect(decoded.length).toBe(32);
    for (const byte of decoded) expect(byte).toBe(9);
  });

  it('returns null via MemoNone constant match', () => {
    const memo = new Memo(MemoNone);
    expect(decodeMemo(memo)).toBeNull();
  });
});
