import { describe, it, expect } from 'vitest';
import {
  InvalidStateTransitionError,
  StreamStateMachine,
  type StreamAction,
  type StreamState,
} from '../src/state-machine.js';

const ALL_STATES: StreamState[] = ['Active', 'Paused', 'Cancelled', 'Completed'];
const ALL_ACTIONS: StreamAction[] = [
  'withdraw',
  'cancel',
  'topUp',
  'updateFlowRate',
  'pause',
  'resume',
  'transfer',
  'split',
];

describe('StreamStateMachine.getNextState unreachable default branch (issue #1051)', () => {
  it('throws InvalidStateTransitionError for every invalid (state, action) pair before reaching switch', () => {
    for (const state of ALL_STATES) {
      const valid = new Set(StreamStateMachine.getValidActions(state));
      for (const action of ALL_ACTIONS) {
        if (!valid.has(action)) {
          expect(() => StreamStateMachine.getNextState(state, action)).toThrow(
            InvalidStateTransitionError,
          );
        }
      }
    }
  });

  it('rejects unknown runtime action strings via assertValidTransition before switch default', () => {
    for (const state of ALL_STATES) {
      expect(() =>
        StreamStateMachine.getNextState(state, 'unknownAction' as unknown as StreamAction),
      ).toThrow(InvalidStateTransitionError);
    }
  });

  it('explicitly handles every valid action in TRANSITION_RULES across all states', () => {
    const handledActions = new Set<StreamAction>();
    for (const state of ALL_STATES) {
      for (const action of StreamStateMachine.getValidActions(state)) {
        handledActions.add(action);
        expect(ALL_STATES).toContain(StreamStateMachine.getNextState(state, action));
      }
    }
    expect(handledActions).toEqual(new Set(ALL_ACTIONS));
  });
});
