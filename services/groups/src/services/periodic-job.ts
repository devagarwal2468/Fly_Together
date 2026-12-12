export interface JobLogger {
  info(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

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
