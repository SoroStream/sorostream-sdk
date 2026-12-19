import { describe, it, expect, vi, afterEach } from 'vitest';
import { WriteRateLimiter } from '../src/writeRateLimiter.js';

describe('Issue #1068: WriteRateLimiter rejects write requests after teardown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects a new write request after dispose() without queueing it', async () => {
    vi.useFakeTimers();
    const limiter = new WriteRateLimiter({
      maxPerSecond: 1,
      burst: 1,
      queueSize: 10,
    });

    await expect(limiter.acquire('withdraw')).resolves.toBeUndefined();

    limiter.dispose();

    const request = limiter.acquire('withdraw');

    await expect(request).rejects.toThrow(
      'WriteRateLimiter: cannot acquire, limiter has been disposed or stopped',
    );
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(10_000);
    await expect(request).rejects.toThrow(/disposed or stopped/);
  });

  it('rejects a new write request after stop() with the same clear error', async () => {
    vi.useFakeTimers();
    const limiter = new WriteRateLimiter({
      maxPerSecond: 10,
      burst: 1,
      queueSize: 1,
    });

    limiter.stop();

    await expect(limiter.acquire('createStream')).rejects.toThrow(/disposed or stopped/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps rejecting requests after repeated dispose() calls', async () => {
    vi.useFakeTimers();
    const limiter = new WriteRateLimiter({ maxPerSecond: 10 });

    limiter.dispose();
    limiter.dispose();

    await expect(limiter.acquire('cancelStream')).rejects.toThrow(/disposed or stopped/);
  });
});
