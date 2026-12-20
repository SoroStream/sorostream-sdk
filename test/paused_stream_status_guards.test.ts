import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isStreamExpiring, isStreamStalled, assertStellarAddress } from '../src/utils.js';
import type { PositiveFlowRate, Stream } from '../src/types.js';

const SENDER = assertStellarAddress('GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ');
const RECIPIENT = assertStellarAddress('GB7TAYRUZGE6TVT7NHP5SMIZRNQA6PLM423EYISAOAP3MKYIQMVYP2JO');
const TOKEN = assertStellarAddress('CAVTXNC2WCHINDNP4VBLSOQA2667VE3RPQZNGD5TFI4U2QSHTVAC667T');

const NOW_SEC = 1_750_000_000;

function makeStream(overrides: Partial<Stream> = {}): Stream {
  return {
    id: 'stream-paused-1',
    sender: SENDER,
    recipient: RECIPIENT,
    token: TOKEN,
    deposit: 100_000_000n,
    flowRate: 1_000n as PositiveFlowRate,
    startTime: NOW_SEC - 1_000_000,
    // Within 1 hour of expiring (< 86400s default threshold)
    endTime: NOW_SEC + 3_600,
    // Over 10 days since last withdrawal (> 604800s default stale threshold)
    lastWithdrawTime: NOW_SEC - 900_000,
    status: 'Active',
    autoRenew: false,
    ...overrides,
  };
}

describe('isStreamExpiring and isStreamStalled for Paused streams (#1160)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_SEC * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns false for both isStreamExpiring and isStreamStalled when status is Paused, even with expiring/stale timestamps', () => {
    const activeStream = makeStream({ status: 'Active' });
    const pausedStream = makeStream({ status: 'Paused', pausedAt: NOW_SEC - 10_000 });

    // Sanity check: the exact same timestamps flag true while Active
    expect(isStreamExpiring(activeStream)).toBe(true);
    expect(isStreamStalled(activeStream)).toBe(true);

    // Paused streams must return false for both checks (default and custom thresholds)
    expect(isStreamExpiring(pausedStream)).toBe(false);
    expect(isStreamExpiring(pausedStream, 1_000_000)).toBe(false);
    expect(isStreamStalled(pausedStream)).toBe(false);
    expect(isStreamStalled(pausedStream, 1)).toBe(false);
  });
});
