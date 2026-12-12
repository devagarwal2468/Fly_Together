import { randomUUID, type KeyObject } from 'node:crypto';
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  integer,
  index,
  varchar,
} from 'drizzle-orm/pg-core';
import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import { DomainEvent, type EventType, type PayloadOf } from '@ft/contracts';
import type { Database, Executor } from './db';
import { serializeError, type Logger } from './logger';
import { signPayload } from './signing';

/** Events written in the same transaction as the business change (transactional outbox). */
export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').primaryKey(),
    type: varchar('type', { length: 80 }).notNull(),
    source: varchar('source', { length: 40 }).notNull(),
    payload: jsonb('payload').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull(),
    lastError: text('last_error'),
    deadAt: timestamp('dead_at', { withTimezone: true }),
  },
  (t) => [index('outbox_pending_idx').on(t.publishedAt, t.nextAttemptAt)],
);

/**
 * Event ids a consumer has already handled (idempotent at-least-once delivery). Rows older than
 * PROCESSED_EVENTS_RETENTION_DAYS are purged hourly (F15); the index serves that delete.
 */
export const processedEvents = pgTable(
  'processed_events',
  {
    eventId: uuid('event_id').primaryKey(),
    type: varchar('type', { length: 80 }).notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('processed_events_processed_at_idx').on(t.processedAt)],
);

/** Deletes dedupe rows processed before `before`; returns how many. */
export async function purgeProcessedEvents(exec: Executor, before: Date): Promise<number> {
  const rows = await exec
    .delete(processedEvents)
    .where(lt(processedEvents.processedAt, before))
    .returning({ id: processedEvents.eventId });
  return rows.length;
}

export async function enqueueEvent<T extends EventType>(
  exec: Executor,
  source: string,
  type: T,
  payload: PayloadOf<T>,
  now: Date = new Date(),
): Promise<string> {
  const id = randomUUID();
  // Validate against the shared contract before it is ever persisted.
  DomainEvent.parse({ id, type, occurredAt: now.toISOString(), source, payload });
  await exec
    .insert(outboxEvents)
    .values({ id, type, source, payload, occurredAt: now, nextAttemptAt: now });
  return id;
}

export interface OutboxRelayOptions {
  db: Database;
  subscribers: string[];
  /** The producer's Ed25519 private key (EVENT_SIGNING_KEY). */
  signingKey: KeyObject;
  logger: Logger;
  batchSize?: number;
  intervalMs?: number;
  maxAttempts?: number;
  timeoutMs?: number;
  /** How long a claimed batch stays invisible to other relays. Default 30s. */
  leaseMs?: number;
  /**
   * Published events older than this are deleted (their payloads may hold personal data).
   * Default 7 (OUTBOX_RETENTION_DAYS). Pending events are never purged.
   */
  retentionDays?: number;
  /**
   * Dead letters (evidence of a failed delivery) are deleted this many days after they died,
   * with a warning that lists them first. Default 30 (DEAD_LETTER_RETENTION_DAYS).
   */
  deadLetterRetentionDays?: number;
  /** How often the running relay purges. Default 1 hour. */
  purgeIntervalMs?: number;
  clock?: () => Date;
}

export const DEFAULT_OUTBOX_RETENTION_DAYS = 7;
export const DEFAULT_DEAD_LETTER_RETENTION_DAYS = 30;
/**
 * How long consumers keep processed event ids (F15). An event can reach a consumer again until
 * it leaves the producer's outbox: automatically for maxRedeliveryWindowMs() (~69 min), and by
 * hand while it is kept (re-driving a dead letter: up to DEAD_LETTER_RETENTION_DAYS after it
 * died; re-sending published events after a consumer restore: up to OUTBOX_RETENTION_DAYS).
 * 35 days = the 30-day dead-letter retention + the automatic window + about 5 days of margin.
 */
export const DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS = 35;
const DAY_MS = 86_400_000;
const DEFAULT_MAX_ATTEMPTS = 15;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_LEASE_MS = 30_000;
/** At most this many dead letters are deleted (and listed in the log) per purge run. */
const DEAD_LETTER_PURGE_BATCH = 500;

/** Wait before the next attempt after `attempts` failed ones: 2 s, 4 s, 8 s ... capped at 10 min. */
export function retryDelayMs(attempts: number): number {
  return Math.min(10 * 60_000, 1000 * 2 ** Math.min(attempts, 10));
}

/**
 * Longest time between the first and the last automatic delivery of one event: every backoff
 * wait before the final attempt, every attempt timing out, and one expired lease. A relay that
 * crashes mid-delivery adds one more lease (30 s) per crash.
 */
export function maxRedeliveryWindowMs(
  o: { maxAttempts?: number; timeoutMs?: number; leaseMs?: number } = {},
): number {
  const attempts = o.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  let total = 0;
  for (let k = 1; k < attempts; k++) total += retryDelayMs(k);
  return total + attempts * (o.timeoutMs ?? DEFAULT_TIMEOUT_MS) + (o.leaseMs ?? DEFAULT_LEASE_MS);
}

/**
 * Polls unpublished events and POSTs each one, Ed25519-signed, to every subscriber.
 * At-least-once: an event is marked published only when all subscribers accepted it;
 * consumers dedupe by event id. Failures back off exponentially (capped at 10 minutes)
 * and are parked as dead letters after maxAttempts.
 */
export class OutboxRelay {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private lastPurgeAt: number | undefined;
  private readonly clock: () => Date;

  constructor(private readonly o: OutboxRelayOptions) {
    this.clock = o.clock ?? (() => new Date());
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.safeTick(), this.o.intervalMs ?? 500);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private async safeTick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.tick();
    } catch (err) {
      this.o.logger.error({ err: serializeError(err) }, 'outbox relay tick failed');
    }
    try {
      // Scheduled on the wall clock; the cutoff uses the injectable clock.
      const due =
        Date.now() - (this.lastPurgeAt ?? -Infinity) >= (this.o.purgeIntervalMs ?? 3_600_000);
      if (due) {
        this.lastPurgeAt = Date.now();
        const purged = await this.purgePublished();
        if (purged > 0) this.o.logger.info({ purged }, 'purged published outbox events');
        await this.purgeDeadLetters();
      }
    } catch (err) {
      this.o.logger.error({ err: serializeError(err) }, 'outbox purge failed');
    } finally {
      this.running = false;
    }
  }

  /**
   * Claims a batch with a lease: rows are locked with FOR UPDATE SKIP LOCKED and their
   * next_attempt_at pushed past the lease, so concurrent relay replicas never take the same
   * event, and an event claimed by a relay that crashed becomes visible again when the lease ends.
   */
  async claimBatch(): Promise<Array<typeof outboxEvents.$inferSelect>> {
    const now = this.clock();
    const leaseUntil = new Date(now.getTime() + (this.o.leaseMs ?? DEFAULT_LEASE_MS));
    return this.o.db.transaction(async (tx) => {
      const due = await tx
        .select({ id: outboxEvents.id })
        .from(outboxEvents)
        .where(
          and(
            isNull(outboxEvents.publishedAt),
            isNull(outboxEvents.deadAt),
            lte(outboxEvents.nextAttemptAt, now),
          ),
        )
        .orderBy(asc(outboxEvents.occurredAt))
        .limit(this.o.batchSize ?? 50)
        .for('update', { skipLocked: true });
      if (due.length === 0) return [];
      const rows = await tx
        .update(outboxEvents)
        .set({ nextAttemptAt: leaseUntil })
        .where(
          inArray(
            outboxEvents.id,
            due.map((d) => d.id),
          ),
        )
        .returning();
      return rows.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    });
  }

  /** Delivers one batch; returns the number of events published. */
  async tick(): Promise<number> {
    const now = this.clock();
    const batch = await this.claimBatch();

    let published = 0;
    for (const row of batch) {
      const body = JSON.stringify({
        id: row.id,
        type: row.type,
        occurredAt: row.occurredAt.toISOString(),
        source: row.source,
        payload: row.payload,
      });
      try {
        await Promise.all(this.o.subscribers.map((url) => this.deliver(url, body)));
        await this.o.db
          .update(outboxEvents)
          .set({ publishedAt: this.clock(), lastError: null })
          .where(eq(outboxEvents.id, row.id));
        published++;
      } catch (err) {
        const attempts = row.attempts + 1;
        const delayMs = retryDelayMs(attempts);
        const dead = attempts >= (this.o.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
        await this.o.db
          .update(outboxEvents)
          .set({
            attempts,
            nextAttemptAt: new Date(now.getTime() + delayMs),
            lastError: String((err as Error).message).slice(0, 500),
            deadAt: dead ? now : null,
          })
          .where(eq(outboxEvents.id, row.id));
        this.o.logger.warn(
          { eventId: row.id, type: row.type, attempts, dead },
          'event delivery failed',
        );
      }
    }
    return published;
  }

  private async deliver(url: string, body: string): Promise<void> {
    const res = await fetch(url, {
      method: 'POST',
      // Sign with the wall clock (not the injected scheduling clock): receivers check freshness against real time.
      headers: {
        'content-type': 'application/json',
        'x-ft-signature': signPayload(this.o.signingKey, body),
      },
      body,
      signal: AbortSignal.timeout(this.o.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`${url} responded ${res.status}`);
  }

  /** Deletes events published more than retentionDays ago; returns how many were deleted. */
  async purgePublished(): Promise<number> {
    const days = this.o.retentionDays ?? DEFAULT_OUTBOX_RETENTION_DAYS;
    const cutoff = new Date(this.clock().getTime() - days * DAY_MS);
    const rows = await this.o.db
      .delete(outboxEvents)
      .where(and(isNotNull(outboxEvents.publishedAt), lt(outboxEvents.publishedAt, cutoff)))
      .returning({ id: outboxEvents.id });
    return rows.length;
  }

  /**
   * Deletes dead letters that died more than deadLetterRetentionDays ago. They are evidence of a
   * failed delivery, so each run first logs (warn) how many go and which ones, then deletes
   * exactly those rows. Returns how many were deleted.
   */
  async purgeDeadLetters(): Promise<number> {
    const days = this.o.deadLetterRetentionDays ?? DEFAULT_DEAD_LETTER_RETENTION_DAYS;
    const cutoff = new Date(this.clock().getTime() - days * DAY_MS);
    const expired = await this.o.db
      .select({
        id: outboxEvents.id,
        type: outboxEvents.type,
        attempts: outboxEvents.attempts,
        deadAt: outboxEvents.deadAt,
      })
      .from(outboxEvents)
      .where(and(isNotNull(outboxEvents.deadAt), lt(outboxEvents.deadAt, cutoff)))
      .orderBy(asc(outboxEvents.deadAt))
      .limit(DEAD_LETTER_PURGE_BATCH);
    if (expired.length === 0) return 0;
    this.o.logger.warn(
      {
        count: expired.length,
        retentionDays: days,
        events: expired.map((e) => ({
          id: e.id,
          type: e.type,
          attempts: e.attempts,
          deadAt: e.deadAt?.toISOString(),
        })),
      },
      'deleting dead-lettered outbox events past retention',
    );
    const rows = await this.o.db
      .delete(outboxEvents)
      .where(
        and(
          inArray(
            outboxEvents.id,
            expired.map((e) => e.id),
          ),
          isNotNull(outboxEvents.deadAt),
        ),
      )
      .returning({ id: outboxEvents.id });
    return rows.length;
  }

  /** Counts for health/metrics. */
  async stats(): Promise<{ pending: number; dead: number }> {
    const r = await this.o.db
      .select({
        pending: sql<number>`count(*) filter (where ${outboxEvents.publishedAt} is null and ${outboxEvents.deadAt} is null)::int`,
        dead: sql<number>`count(*) filter (where ${outboxEvents.deadAt} is not null)::int`,
      })
      .from(outboxEvents);
    return r[0] ?? { pending: 0, dead: 0 };
  }
}
