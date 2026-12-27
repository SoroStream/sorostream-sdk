/**
 * Issue #890: getNextState 'withdraw' from 'Active' only completes when
 * isFullyWithdrawn or isExpired is set.
 * Issue #1050: omitting context entirely is equivalent to passing
 * { isFullyWithdrawn: false, isExpired: false } — both leave the state unchanged.
 */
import { describe, it, expect } from 'vitest';
import { StreamStateMachine } from '../src/state-machine.js';

describe("StreamStateMachine.getNextState('Active', 'withdraw')", () => {
  it('leaves the state unchanged with no context', () => {
    expect(StreamStateMachine.getNextState('Active', 'withdraw')).toBe('Active');
    expect(StreamStateMachine.getNextState('Active', 'withdraw', {})).toBe('Active');
  });

  it('treats omitted context identically to explicit false flags', () => {
    const omitted = StreamStateMachine.getNextState('Active', 'withdraw');
    const explicitFalse = StreamStateMachine.getNextState('Active', 'withdraw', {
      isFullyWithdrawn: false,
      isExpired: false,
    });

    expect(omitted).toBe('Active');
    expect(explicitFalse).toBe('Active');
    expect(omitted).toBe(explicitFalse);
  });

  it('returns Completed when isFullyWithdrawn is true', () => {
    expect(StreamStateMachine.getNextState('Active', 'withdraw', { isFullyWithdrawn: true })).toBe(
      'Completed',
    );
  });

  it('returns Completed when isExpired is true', () => {
    expect(StreamStateMachine.getNextState('Active', 'withdraw', { isExpired: true })).toBe(
      'Completed',
    );
  });
});
