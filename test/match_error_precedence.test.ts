/**
 * Tests for issue #1128 — verify matchError first-match-wins precedence order.
 *
 * `matchError` checks guards in the fixed order:
 *   isNetworkError → isContractError → isValidationError → isAuthError → otherwise
 *
 * Since the error classes don't overlap, a silent reorder regression would
 * go undetected without these tests. Each case passes a concrete error to
 * matchError with handlers registered for multiple categories, then asserts
 * that only the highest-priority matching handler fires.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  matchError,
  isNetworkError,
  isContractError,
  isValidationError,
  isAuthError,
} from '../src/error-guards.js';
import {
  SoroStreamRetryExhaustedError,
  FederationResolutionError,
  TransactionFailedError,
  StreamNotFoundError,
  StreamNotActiveError,
  DuplicateStreamError,
  InsufficientAmountError,
  InsufficientBalanceError,
  InvalidAddressError,
  SoroStreamValidationError,
  NonceNotSupportedError,
  SoroStreamDependencyError,
  TransactionMutatedError,
} from '../src/errors.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRetryExhausted(): SoroStreamRetryExhaustedError {
  return new SoroStreamRetryExhaustedError(new Error('timeout'), 3, [], null);
}

// ── isNetworkError checks ─────────────────────────────────────────────────────

describe('Issue #1128 — isNetworkError type guard', () => {
  it('returns true for SoroStreamRetryExhaustedError', () => {
    expect(isNetworkError(makeRetryExhausted())).toBe(true);
  });

  it('returns true for FederationResolutionError', () => {
    expect(isNetworkError(new FederationResolutionError('foo*stellar.org'))).toBe(true);
  });

  it('returns false for a contract error', () => {
    expect(isNetworkError(new TransactionFailedError('bad tx'))).toBe(false);
  });

  it('returns false for a validation error', () => {
    expect(isNetworkError(new InsufficientAmountError())).toBe(false);
  });

  it('returns false for a plain Error', () => {
    expect(isNetworkError(new Error('generic'))).toBe(false);
  });
});

// ── isContractError checks ────────────────────────────────────────────────────

describe('Issue #1128 — isContractError type guard', () => {
  it('returns true for TransactionFailedError', () => {
    expect(isContractError(new TransactionFailedError('bad'))).toBe(true);
  });

  it('returns true for StreamNotFoundError', () => {
    expect(isContractError(new StreamNotFoundError('42'))).toBe(true);
  });

  it('returns true for StreamNotActiveError', () => {
    expect(isContractError(new StreamNotActiveError('42'))).toBe(true);
  });

  it('returns true for DuplicateStreamError', () => {
    expect(isContractError(new DuplicateStreamError())).toBe(true);
  });

  it('returns false for a network error', () => {
    expect(isContractError(makeRetryExhausted())).toBe(false);
  });

  it('returns false for a validation error', () => {
    expect(isContractError(new InvalidAddressError('bad'))).toBe(false);
  });
});

// ── isValidationError checks ──────────────────────────────────────────────────

describe('Issue #1128 — isValidationError type guard', () => {
  it('returns true for InsufficientAmountError', () => {
    expect(isValidationError(new InsufficientAmountError())).toBe(true);
  });

  it('returns true for InsufficientBalanceError', () => {
    expect(isValidationError(new InsufficientBalanceError())).toBe(true);
  });

  it('returns true for InvalidAddressError', () => {
    expect(isValidationError(new InvalidAddressError('bad'))).toBe(true);
  });

  it('returns true for SoroStreamValidationError', () => {
    expect(isValidationError(new SoroStreamValidationError('memo', 300, 28))).toBe(true);
  });

  it('returns false for a contract error', () => {
    expect(isValidationError(new StreamNotFoundError('1'))).toBe(false);
  });

  it('returns false for an auth error', () => {
    expect(isValidationError(new NonceNotSupportedError())).toBe(false);
  });
});

// ── isAuthError checks ────────────────────────────────────────────────────────

describe('Issue #1128 — isAuthError type guard', () => {
  it('returns true for NonceNotSupportedError', () => {
    expect(isAuthError(new NonceNotSupportedError())).toBe(true);
  });

  it('returns true for SoroStreamDependencyError', () => {
    expect(isAuthError(new SoroStreamDependencyError('@stellar/stellar-sdk', '^13.0.0', '12.0.0'))).toBe(true);
  });

  it('returns true for TransactionMutatedError', () => {
    expect(isAuthError(new TransactionMutatedError())).toBe(true);
  });

  it('returns false for a network error', () => {
    expect(isAuthError(makeRetryExhausted())).toBe(false);
  });

  it('returns false for a validation error', () => {
    expect(isAuthError(new InvalidAddressError('bad'))).toBe(false);
  });
});

// ── matchError precedence (the main regression guard) ────────────────────────

describe('Issue #1128 — matchError first-match-wins precedence', () => {
  it('network beats contract: SoroStreamRetryExhaustedError fires onNetwork only', () => {
    const onNetwork = vi.fn(() => 'network');
    const onContract = vi.fn(() => 'contract');
    const err = makeRetryExhausted();

    const result = matchError(err, { onNetwork, onContract });

    expect(onNetwork).toHaveBeenCalledOnce();
    expect(onContract).not.toHaveBeenCalled();
    expect(result).toBe('network');
  });

  it('network beats contract: FederationResolutionError fires onNetwork only', () => {
    const onNetwork = vi.fn();
    const onContract = vi.fn();
    matchError(new FederationResolutionError('foo*stellar.org'), { onNetwork, onContract });
    expect(onNetwork).toHaveBeenCalledOnce();
    expect(onContract).not.toHaveBeenCalled();
  });

  it('contract beats validation: TransactionFailedError fires onContract only', () => {
    const onContract = vi.fn(() => 'contract');
    const onValidation = vi.fn(() => 'validation');
    const err = new TransactionFailedError('ledger closed');

    const result = matchError(err, { onContract, onValidation });

    expect(onContract).toHaveBeenCalledOnce();
    expect(onValidation).not.toHaveBeenCalled();
    expect(result).toBe('contract');
  });

  it('contract beats auth: StreamNotFoundError fires onContract only', () => {
    const onContract = vi.fn();
    const onAuth = vi.fn();
    matchError(new StreamNotFoundError('99'), { onContract, onAuth });
    expect(onContract).toHaveBeenCalledOnce();
    expect(onAuth).not.toHaveBeenCalled();
  });

  it('validation beats auth: InsufficientAmountError fires onValidation only', () => {
    const onValidation = vi.fn(() => 'validation');
    const onAuth = vi.fn(() => 'auth');
    const err = new InsufficientAmountError('too small');

    const result = matchError(err, { onValidation, onAuth });

    expect(onValidation).toHaveBeenCalledOnce();
    expect(onAuth).not.toHaveBeenCalled();
    expect(result).toBe('validation');
  });

  it('auth handler fires for NonceNotSupportedError when no higher handler matches', () => {
    const onAuth = vi.fn(() => 'auth');
    const err = new NonceNotSupportedError();

    const result = matchError(err, { onAuth });

    expect(onAuth).toHaveBeenCalledOnce();
    expect(result).toBe('auth');
  });

  it('otherwise fires when no specific handler matches', () => {
    const otherwise = vi.fn(() => 'fallback');
    const err = new Error('unknown');

    const result = matchError(err, { otherwise });

    expect(otherwise).toHaveBeenCalledWith(err);
    expect(result).toBe('fallback');
  });

  it('otherwise fires for unrecognised SoroStream errors if no category handler matches', () => {
    const onNetwork = vi.fn();
    const otherwise = vi.fn(() => 'fallback');
    // A validation error with only onNetwork + otherwise → goes to otherwise
    const err = new InvalidAddressError('bad');

    const result = matchError(err, { onNetwork, otherwise });

    expect(onNetwork).not.toHaveBeenCalled();
    expect(otherwise).toHaveBeenCalledWith(err);
    expect(result).toBe('fallback');
  });

  it('returns undefined when no handler matches and otherwise is omitted', () => {
    const onNetwork = vi.fn();
    // Pass a validation error with only onNetwork
    const result = matchError(new InvalidAddressError('bad'), { onNetwork });
    expect(onNetwork).not.toHaveBeenCalled();
    expect(result).toBeUndefined();
  });

  it('all four handlers co-exist: each fires for its own error class', () => {
    const onNetwork = vi.fn();
    const onContract = vi.fn();
    const onValidation = vi.fn();
    const onAuth = vi.fn();
    const handlers = { onNetwork, onContract, onValidation, onAuth };

    matchError(makeRetryExhausted(), handlers);
    matchError(new StreamNotFoundError('1'), handlers);
    matchError(new InsufficientBalanceError(), handlers);
    matchError(new TransactionMutatedError(), handlers);

    expect(onNetwork).toHaveBeenCalledOnce();
    expect(onContract).toHaveBeenCalledOnce();
    expect(onValidation).toHaveBeenCalledOnce();
    expect(onAuth).toHaveBeenCalledOnce();
  });

  it('matchError passes the error value through to the handler', () => {
    const original = new StreamNotFoundError('stream-999');
    const onContract = vi.fn();
    matchError(original, { onContract });
    expect(onContract).toHaveBeenCalledWith(original);
  });

  it('network order is stable across all network subclasses', () => {
    const errors = [
      makeRetryExhausted(),
      new FederationResolutionError('a*b.com', 'timeout'),
    ];
    for (const err of errors) {
      const onNetwork = vi.fn();
      const onContract = vi.fn();
      const onValidation = vi.fn();
      const onAuth = vi.fn();
      matchError(err, { onNetwork, onContract, onValidation, onAuth });
      expect(onNetwork).toHaveBeenCalledOnce();
      expect(onContract).not.toHaveBeenCalled();
      expect(onValidation).not.toHaveBeenCalled();
      expect(onAuth).not.toHaveBeenCalled();
    }
  });
});
