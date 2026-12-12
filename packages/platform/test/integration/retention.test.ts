import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb, silentLogger } from '../../src/testing';
import {
  DEFAULT_DEAD_LETTER_RETENTION_DAYS,
  DEFAULT_OUTBOX_RETENTION_DAYS,
  DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS,
  enqueueEvent,
  maxRedeliveryWindowMs,
  outboxEvents,
  OutboxRelay,
  processedEvents,
  purgeProcessedEvents,
  retryDelayMs,
} from '../../src/outbox';
import type { Logger } from '../../src/logger';

const SIGNING_KEY = generateKeyPairSync('ed25519').privateKey;
const DAY = 86_400_000;
const NOW = new Date('2026-12-12T10:00:00Z');
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

/**
 * F15: how long consumers must remember event ids. A consumer can see an event again
 * - automatically while the relay retries it (until it is published or dead-lettered), and
 * - by hand while it is still in the producer's outbox: re-driving a dead letter (reset dead_at)
 *   or re-sending published events after a consumer restore (docs/DATABASE_SCHEMA.md).
 * Dedupe rows must outlive all of that, or a redelivered event would be applied twice.
 */
describe('retention numbers', () => {
  it('backs off 2 s, 4 s, ... capped at 10 minutes', () => {
    expect([1, 2, 3, 9, 10, 14].map(retryDelayMs)).toEqual([
      2_000, 4_000, 8_000, 512_000, 600_000, 600_000,
    ]);
  });

  it('retries automatically for about 69 minutes before an event is dead-lettered', () => {
    // 2+4+...+512 s = 1022 s, plus five capped 600 s waits = 4022 s between the 15 attempts,
    // plus 15 x 5 s HTTP timeouts and one 30 s lease: 4127 s.
    expect(maxRedeliveryWindowMs()).toBe(4_127_000);
  });

  it('keeps dedupe rows longer than any redelivery window', () => {
    const lastPossibleRedelivery =
      Math.max(DEFAULT_DEAD_LETTER_RETENTION_DAYS, DEFAULT_OUTBOX_RETENTION_DAYS) * DAY +
      maxRedeliveryWindowMs();
    expect(DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS * DAY).toBeGreaterThan(lastPossibleRedelivery);
    expect(DEFAULT_PROCESSED_EVENTS_RETENTION_DAYS).toBe(35);
    expect(DEFAULT_DEAD_LETTER_RETENTION_DAYS).toBe(30);
  });
});

describe('purgeProcessedEvents', () => {
  it('deletes only dedupe rows older than the cutoff and returns how many', async () => {
    const { db, close } = await createTestDb({ processed_events: processedEvents });
    closers.push(close);
    const ids = { old: randomUUID(), edge: randomUUID(), recent: randomUUID() };
    await db.insert(processedEvents).values([
      {
        eventId: ids.old,
        type: 'user.registered',
        processedAt: new Date(NOW.getTime() - 36 * DAY),
      },
      { eventId: ids.edge, type: 'user.erased', processedAt: new Date(NOW.getTime() - 35 * DAY) },
      { eventId: ids.recent, type: 'group.created', processedAt: new Date(NOW.getTime() - DAY) },
    ]);
    const cutoff = new Date(NOW.getTime() - 35 * DAY);
    expect(await purgeProcessedEvents(db, cutoff)).toBe(1);
    const left = (await db.select({ id: processedEvents.eventId }).from(processedEvents))
      .map((r) => r.id)
      .sort();
    expect(left).toEqual([ids.edge, ids.recent].sort());
    expect(await purgeProcessedEvents(db, cutoff)).toBe(0);
  });
});

describe('dead-letter retention', () => {
  function capturingLogger() {
    const warn = vi.fn();
    const logger = { ...silentLogger(), warn } as unknown as Logger;
    // pino's child/level helpers are not needed by the relay.
    return { logger, warn };
  }

  async function seed() {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    const ids: Record<string, string> = {};
    for (const name of ['oldDead', 'youngDead', 'oldPending', 'recentPublished']) {
      ids[name] = await enqueueEvent(
        db,
        'groups',
        'group.created',
        {
          groupId: name,
          route: 'BLR → DEL',
          recipientUserIds: [],
          createdBy: 'u',
          travelDate: '2027-10-27',
        },
        new Date(NOW.getTime() - 60 * DAY),
      );
    }
    const set = (id: string, values: Partial<typeof outboxEvents.$inferInsert>) =>
      db
        .update(outboxEvents)
        .set(values)
        .where(sql`${outboxEvents.id} = ${id}`);
    await set(ids.oldDead!, { deadAt: new Date(NOW.getTime() - 31 * DAY), attempts: 15 });
    await set(ids.youngDead!, { deadAt: new Date(NOW.getTime() - 29 * DAY), attempts: 15 });
    await set(ids.recentPublished!, { publishedAt: new Date(NOW.getTime() - DAY) });
    const remaining = async () =>
      (await db.select({ id: outboxEvents.id }).from(outboxEvents)).map((r) => r.id).sort();
    return { db, ids, remaining };
  }

  it('deletes dead letters older than 30 days by default, logging the count and ids first', async () => {
    const { db, ids, remaining } = await seed();
    const { logger, warn } = capturingLogger();
    const relay = new OutboxRelay({
      db,
      subscribers: [],
      signingKey: SIGNING_KEY,
      logger,
      clock: () => NOW,
    });
    expect(await relay.purgeDeadLetters()).toBe(1);
    expect(await remaining()).toEqual(
      [ids.youngDead!, ids.oldPending!, ids.recentPublished!].sort(),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        count: 1,
        retentionDays: 30,
        events: [expect.objectContaining({ id: ids.oldDead, type: 'group.created', attempts: 15 })],
      }),
      'deleting dead-lettered outbox events past retention',
    );
  });

  it('honours deadLetterRetentionDays and logs nothing when there is nothing to delete', async () => {
    const { db, remaining } = await seed();
    const { logger, warn } = capturingLogger();
    const relay = new OutboxRelay({
      db,
      subscribers: [],
      signingKey: SIGNING_KEY,
      logger,
      clock: () => NOW,
      deadLetterRetentionDays: 60,
    });
    expect(await relay.purgeDeadLetters()).toBe(0);
    expect(await remaining()).toHaveLength(4);
    expect(warn).not.toHaveBeenCalled();
  });

  it('runs on the relay timer together with the published-event purge', async () => {
    const { db, ids, remaining } = await seed();
    const relay = new OutboxRelay({
      db,
      subscribers: [],
      signingKey: SIGNING_KEY,
      logger: silentLogger(),
      clock: () => NOW,
      intervalMs: 10,
    });
    relay.start();
    closers.push(async () => relay.stop());
    const deadline = Date.now() + 5000;
    while ((await remaining()).includes(ids.oldDead!) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(await remaining()).not.toContain(ids.oldDead!);
    expect(await remaining()).toContain(ids.youngDead!);
  });
});
