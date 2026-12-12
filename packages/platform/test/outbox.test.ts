import { describe, expect, it, afterEach } from 'vitest';
import Fastify from 'fastify';
import { sql } from 'drizzle-orm';
import { createTestDb } from '../src/testing';
import { outboxEvents, enqueueEvent, OutboxRelay } from '../src/outbox';
import { verifySignature } from '../src/signing';
import { rowsOf } from '../src/db';
import { silentLogger } from '../src/testing';

const SECRET = 'x'.repeat(32);
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function subscriber(failTimes = 0) {
  const received: unknown[] = [];
  let calls = 0;
  const app = Fastify();
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_r, body, done) =>
    done(null, body),
  );
  app.post('/internal/events', async (req, reply) => {
    calls++;
    if (calls <= failTimes) return reply.code(503).send();
    const raw = req.body as string;
    if (!verifySignature(SECRET, raw, req.headers['x-ft-signature'] as string))
      return reply.code(401).send();
    received.push(JSON.parse(raw));
    return { ok: true };
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  closers.push(() => app.close());
  return { url: `${url}/internal/events`, received, calls: () => calls };
}

describe('transactional outbox', () => {
  it('stores events in the caller transaction and relays them signed', async () => {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    const sub = await subscriber();
    await db.transaction(async (tx) => {
      await enqueueEvent(tx, 'groups', 'group.created', {
        groupId: 'g1',
        route: 'BLR → DEL',
        recipientUserIds: ['u1'],
        createdBy: 'u1',
        travelDate: '2027-10-27',
      });
    });
    const relay = new OutboxRelay({
      db,
      subscribers: [sub.url],
      secret: SECRET,
      logger: silentLogger(),
    });
    expect(await relay.tick()).toBe(1);
    expect(sub.received).toHaveLength(1);
    expect(sub.received[0]).toMatchObject({ type: 'group.created', source: 'groups' });
    expect(await relay.tick()).toBe(0); // already published
  });

  it('does not publish events whose transaction rolled back', async () => {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    await expect(
      db.transaction(async (tx) => {
        await enqueueEvent(tx, 'groups', 'group.created', {
          groupId: 'g1',
          route: 'r',
          recipientUserIds: [],
          createdBy: 'u',
          travelDate: '2027-10-27',
        });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    const rows = rowsOf<{ n: number }>(
      await db.execute(sql`select count(*)::int as n from outbox_events`),
    );
    expect(rows[0]!.n).toBe(0);
  });

  it('rejects payloads that break the event contract', async () => {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    await expect(
      // @ts-expect-error deliberately wrong payload
      enqueueEvent(db, 'groups', 'group.created', { groupId: 'g1' }),
    ).rejects.toThrow();
  });

  it('retries with backoff when a subscriber is down', async () => {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    const sub = await subscriber(1);
    await enqueueEvent(db, 'identity', 'user.registered', {
      userId: 'u1',
      name: 'A',
      recipientUserIds: ['u1'],
    });
    let now = new Date('2026-12-12T10:00:00Z');
    const relay = new OutboxRelay({
      db,
      subscribers: [sub.url],
      secret: SECRET,
      logger: silentLogger(),
      clock: () => now,
    });
    expect(await relay.tick()).toBe(0);
    expect(await relay.tick()).toBe(0); // backoff not elapsed yet
    expect(sub.calls()).toBe(1);
    now = new Date(now.getTime() + 60_000);
    expect(await relay.tick()).toBe(1);
    expect(sub.received).toHaveLength(1);
  });
});
