import { IDEMPOTENCY_KEY_TTL_MS } from '../repositories/idempotency-store';

export interface PurgeLogger {
  info(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}

/**
 * Deletes Idempotency-Key rows older than 48 h every `intervalMs` (security review F15). The
 * timer is unref'd so it never keeps the process alive. Failures are logged and retried on the
 * next tick. Returns a function that stops the timer.
 */
export function startIdempotencyPurge(o: {
  purge: (before: Date) => Promise<number>;
  clock: () => Date;
  intervalMs: number;
  logger: PurgeLogger;
  maxAgeMs?: number;
}): () => void {
  const maxAge = o.maxAgeMs ?? IDEMPOTENCY_KEY_TTL_MS;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const removed = await o.purge(new Date(o.clock().getTime() - maxAge));
      if (removed > 0) o.logger.info({ removed }, 'purged expired idempotency keys');
    } catch (err) {
      o.logger.error({ errType: (err as Error).name }, 'idempotency key purge failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), o.intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
