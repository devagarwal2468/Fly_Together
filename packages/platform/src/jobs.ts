import { DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS } from './outbox';

export interface JobLogger {
  info(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Runs `run` every `intervalMs` (never overlapping), logging how many rows it changed. The timer
 * is unref'd so it never keeps the process alive; failures are logged by error type only and
 * retried on the next tick. Returns a function that stops the timer.
 */
export function startPeriodicJob(o: {
  name: string;
  run: () => Promise<number>;
  intervalMs: number;
  logger: JobLogger;
}): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const changed = await o.run();
      if (changed > 0) o.logger.info({ job: o.name, changed }, 'periodic job done');
    } catch (err) {
      o.logger.error({ job: o.name, errType: (err as Error).name }, 'periodic job failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), o.intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

/**
 * Hourly delete of consumer dedupe rows older than `retentionDays` (F15). `purge` is usually
 * `(before) => purgeProcessedEvents(db, before)`. See DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS
 * for why the retention must outlast every redelivery window.
 */
export function startProcessedEventsPurge(o: {
  purge: (before: Date) => Promise<number>;
  clock: () => Date;
  logger: JobLogger;
  retentionDays?: number;
  intervalMs?: number;
}): () => void {
  const days = o.retentionDays ?? DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS;
  return startPeriodicJob({
    name: 'purge processed events',
    run: () => o.purge(new Date(o.clock().getTime() - days * DAY_MS)),
    intervalMs: o.intervalMs ?? HOUR_MS,
    logger: o.logger,
  });
}
