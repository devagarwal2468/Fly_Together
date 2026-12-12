import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPeriodicJob } from '../../src/services/periodic-job';

const logger = () => ({ info: vi.fn(), error: vi.fn() });
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('startPeriodicJob', () => {
  it('runs on every tick, logs non-zero counts, and stops', async () => {
    const run = vi.fn(async () => 2);
    const log = logger();
    const stop = startPeriodicJob({
      name: 'expire stale quotes',
      run,
      intervalMs: 1000,
      logger: log,
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(run).toHaveBeenCalledTimes(3);
    expect(log.info).toHaveBeenCalledWith(
      { job: 'expire stale quotes', changed: 2 },
      'periodic job done',
    );
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('logs a failure without the error message and keeps running', async () => {
    const run = vi.fn().mockRejectedValueOnce(new TypeError('secret detail')).mockResolvedValue(0);
    const log = logger();
    const stop = startPeriodicJob({ name: 'j', run, intervalMs: 1000, logger: log });
    await vi.advanceTimersByTimeAsync(2000);
    expect(log.error).toHaveBeenCalledWith(
      { job: 'j', errType: 'TypeError' },
      'periodic job failed',
    );
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('secret detail');
    expect(run).toHaveBeenCalledTimes(2);
    expect(log.info).not.toHaveBeenCalled();
    stop();
  });

  it('never overlaps a slow run', async () => {
    let release!: () => void;
    const run = vi.fn(() => new Promise<number>((r) => (release = () => r(0))));
    const stop = startPeriodicJob({ name: 'j', run, intervalMs: 1000, logger: logger() });
    await vi.advanceTimersByTimeAsync(3000);
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(2);
    stop();
  });
});
