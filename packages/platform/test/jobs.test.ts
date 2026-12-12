import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPeriodicJob, startProcessedEventsPurge } from '../src/jobs';

const DAY = 86_400_000;
const logger = () => ({ info: vi.fn(), error: vi.fn() });
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('startPeriodicJob', () => {
  it('runs every interval, logs non-zero counts, never overlaps, and stops', async () => {
    let release!: () => void;
    const run = vi.fn(() => new Promise<number>((r) => (release = () => r(3))));
    const log = logger();
    const stop = startPeriodicJob({ name: 'j', run, intervalMs: 1000, logger: log });
    await vi.advanceTimersByTimeAsync(3000);
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(1000);
    expect(log.info).toHaveBeenCalledWith({ job: 'j', changed: 3 }, 'periodic job done');
    expect(run).toHaveBeenCalledTimes(2);
    release();
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

// F15: consumer dedupe rows are deleted hourly once they are older than the retention period.
describe('startProcessedEventsPurge', () => {
  it('purges hourly with a cutoff of now minus the retention days (default 35)', async () => {
    let now = new Date('2026-12-12T10:00:00Z');
    const purge = vi.fn(async () => 2);
    const log = logger();
    const stop = startProcessedEventsPurge({ purge, clock: () => now, logger: log });
    await vi.advanceTimersByTimeAsync(59 * 60_000);
    expect(purge).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(purge).toHaveBeenCalledWith(new Date(now.getTime() - 35 * DAY));
    now = new Date(now.getTime() + DAY);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(purge).toHaveBeenLastCalledWith(new Date(now.getTime() - 35 * DAY));
    expect(log.info).toHaveBeenCalledWith(
      { job: 'purge processed events', changed: 2 },
      'periodic job done',
    );
    stop();
  });

  it('uses the configured retention', async () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const purge = vi.fn(async () => 0);
    const stop = startProcessedEventsPurge({
      purge,
      clock: () => now,
      logger: logger(),
      retentionDays: 40,
      intervalMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(purge).toHaveBeenCalledWith(new Date(now.getTime() - 40 * DAY));
    stop();
  });
});
