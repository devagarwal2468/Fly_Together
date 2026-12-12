import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startIdempotencyPurge } from '../../src/services/idempotency-purge';

/** The timer in main.ts, tested with a fake purge function and fake timers (no database). */
const logger = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });
const NOW = new Date('2027-01-03T00:00:00Z');

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('startIdempotencyPurge', () => {
  it('purges keys older than 48 h on every tick until stopped', async () => {
    const purge = vi.fn(async (_before: Date) => 3);
    const log = logger();
    const stop = startIdempotencyPurge({
      purge,
      clock: () => NOW,
      intervalMs: 60_000,
      logger: log,
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(purge).toHaveBeenCalledTimes(1);
    expect(purge.mock.calls[0]![0]).toEqual(new Date(NOW.getTime() - 48 * 3_600_000));
    expect(log.info).toHaveBeenCalledWith({ removed: 3 }, 'purged expired idempotency keys');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(purge).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(purge).toHaveBeenCalledTimes(3);
  });

  it('logs a failure and keeps running', async () => {
    const purge = vi
      .fn<(before: Date) => Promise<number>>()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValue(0);
    const log = logger();
    const stop = startIdempotencyPurge({ purge, clock: () => NOW, intervalMs: 1000, logger: log });
    await vi.advanceTimersByTimeAsync(1000);
    expect(log.error).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(purge).toHaveBeenCalledTimes(2);
    expect(log.info).not.toHaveBeenCalled(); // nothing removed, nothing logged
    stop();
  });
});
