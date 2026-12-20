import { describe, it, expect } from 'vitest';
import { StreamStateMachine } from '../src/state-machine.js';

describe("StreamStateMachine.getNextState 'withdraw' omitted context semantics (issue #1050)", () => {
  it('treats omitted context identically to { isFullyWithdrawn: false, isExpired: false } for Active streams', () => {
    const withUndefined = StreamStateMachine.getNextState('Active', 'withdraw');
    const withEmpty = StreamStateMachine.getNextState('Active', 'withdraw', {});
    const withExplicitFalse = StreamStateMachine.getNextState('Active', 'withdraw', {
      isFullyWithdrawn: false,
      isExpired: false,
    });

    expect(withUndefined).toBe('Active');
    expect(withEmpty).toBe('Active');
    expect(withExplicitFalse).toBe('Active');
  });

  it('treats omitted context identically to explicit false flags for Paused streams', () => {
    expect(StreamStateMachine.getNextState('Paused', 'withdraw')).toBe('Paused');
    expect(StreamStateMachine.getNextState('Paused', 'withdraw', {})).toBe('Paused');
    expect(
      StreamStateMachine.getNextState('Paused', 'withdraw', {
        isFullyWithdrawn: false,
        isExpired: false,
      }),
    ).toBe('Paused');
  });

  it('transitions to Completed only when context explicitly sets isFullyWithdrawn or isExpired', () => {
    expect(StreamStateMachine.getNextState('Active', 'withdraw', { isFullyWithdrawn: true })).toBe(
      'Completed',
    );
    expect(StreamStateMachine.getNextState('Active', 'withdraw', { isExpired: true })).toBe(
      'Completed',
    );
    expect(StreamStateMachine.getNextState('Paused', 'withdraw', { isFullyWithdrawn: true })).toBe(
      'Completed',
    );
  });
});
