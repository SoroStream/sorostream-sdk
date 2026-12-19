import { describe, it, expect } from 'vitest';
import { CircuitBreaker } from '../src/circuitBreaker.js';

/** #1082: getState() reports CLOSED, OPEN and HALF_OPEN for observability. */
describe('CircuitBreaker.getState (#1082)', () => {
  const fail = () => Promise.reject(new Error('boom'));

  it('reports CLOSED, then OPEN after the threshold, then HALF_OPEN during the probe', async () => {
    const breaker = new CircuitBreaker({ threshold: 1, cooldownMs: 5 });
    expect(breaker.getState()).toBe('CLOSED');

    await expect(breaker.call(fail)).rejects.toThrow('boom');
    expect(breaker.getState()).toBe('OPEN');

    await new Promise((r) => setTimeout(r, 10));
    let stateDuringProbe: string | undefined;
    await breaker.call(async () => {
      stateDuringProbe = breaker.getState();
    });
    expect(stateDuringProbe).toBe('HALF_OPEN');
    expect(breaker.getState()).toBe('CLOSED');
  });

  it('is a read-only observation: reading it does not change the state', async () => {
    const breaker = new CircuitBreaker({ threshold: 1, cooldownMs: 60_000 });
    await expect(breaker.call(fail)).rejects.toThrow('boom');
    for (let i = 0; i < 3; i++) expect(breaker.getState()).toBe('OPEN');
  });
});
