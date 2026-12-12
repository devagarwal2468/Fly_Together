import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, afterEach } from 'vitest';
import Fastify from 'fastify';
import { sql } from 'drizzle-orm';
import { createTestDb } from '../../src/testing';
import { outboxEvents, enqueueEvent, OutboxRelay } from '../../src/outbox';
import { verifySignature } from '../../src/signing';
import { rowsOf } from '../../src/db';
import { silentLogger } from '../../src/testing';

// The relay signs with the producer's Ed25519 private key; subscribers hold the public key.
const KEYS = generateKeyPairSync('ed25519');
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
    if (!verifySignature(KEYS.publicKey, raw, req.headers['x-ft-signature'] as string))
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
      signingKey: KEYS.privateKey,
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
    // Enqueue on the relay's own clock: with the real clock the event's first attempt time
    // would be "after" this fixed time on any day past it, and the relay would never claim it.
    let now = new Date('2026-12-12T10:00:00Z');
    await enqueueEvent(
      db,
      'identity',
      'user.registered',
      { userId: 'u1', name: 'A', recipientUserIds: ['u1'] },
      now,
    );
    const relay = new OutboxRelay({
      db,
      subscribers: [sub.url],
      signingKey: KEYS.privateKey,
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

  it('lets two relay replicas share the work without double delivery', async () => {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    const sub = await subscriber();
    for (let i = 0; i < 10; i++) {
      await enqueueEvent(db, 'identity', 'user.registered', {
        userId: `u${i}`,
        name: 'A',
        recipientUserIds: [`u${i}`],
      });
    }
    const opts = {
      db,
      subscribers: [sub.url],
      signingKey: KEYS.privateKey,
      logger: silentLogger(),
      batchSize: 3,
    };
    const a = new OutboxRelay(opts);
    const b = new OutboxRelay(opts);
    let total = 0;
    for (let round = 0; round < 5; round++) {
      const [x, y] = await Promise.all([a.tick(), b.tick()]);
      total += x + y;
    }
    expect(total).toBe(10);
    expect(sub.received).toHaveLength(10);
    expect(new Set(sub.received.map((e) => (e as { id: string }).id)).size).toBe(10);
  });

  it('re-delivers an event whose claim lease expired (relay crashed mid-delivery)', async () => {
    const { db, close } = await createTestDb({ outbox_events: outboxEvents });
    closers.push(close);
    const sub = await subscriber();
    await enqueueEvent(db, 'identity', 'user.registered', {
      userId: 'u1',
      name: 'A',
      recipientUserIds: ['u1'],
    });
    let now = new Date();
    const relay = new OutboxRelay({
      db,
      subscribers: [sub.url],
      signingKey: KEYS.privateKey,
      logger: silentLogger(),
      clock: () => now,
      leaseMs: 30_000,
    });
    const claimed = await relay.claimBatch();
    expect(claimed).toHaveLength(1);
    // Crash: claimed but never delivered. Before the lease expires nobody else may take it.
    expect(await relay.claimBatch()).toHaveLength(0);
    now = new Date(now.getTime() + 31_000);
    expect(await relay.tick()).toBe(1);
    expect(sub.received).toHaveLength(1);
  });

  // F8a/F15: published events (payloads may hold personal data) are deleted after the retention
  // period. Pending and dead-lettered events are kept.
  describe('retention', () => {
    const DAY = 86_400_000;
    async function seed() {
      const { db, close } = await createTestDb({ outbox_events: outboxEvents });
      closers.push(close);
      const now = new Date('2026-12-12T10:00:00Z');
      const ids: Record<string, string> = {};
      for (const name of ['oldPublished', 'recentPublished', 'oldPending', 'oldDead']) {
        ids[name] = await enqueueEvent(
          db,
          'identity',
          'user.registered',
          { userId: name, name: 'Asha Rawat', recipientUserIds: [name] },
          new Date(now.getTime() - 30 * DAY),
        );
      }
      const set = (id: string, values: Partial<typeof outboxEvents.$inferInsert>) =>
        db
          .update(outboxEvents)
          .set(values)
          .where(sql`${outboxEvents.id} = ${id}`);
      await set(ids.oldPublished!, { publishedAt: new Date(now.getTime() - 8 * DAY) });
      await set(ids.recentPublished!, { publishedAt: new Date(now.getTime() - 6 * DAY) });
      await set(ids.oldDead!, { deadAt: new Date(now.getTime() - 20 * DAY) });
      const remaining = async () =>
        (await db.select({ id: outboxEvents.id }).from(outboxEvents)).map((r) => r.id).sort();
      return { db, now, ids, remaining };
    }

    it('purgePublished deletes only events published longer ago than retentionDays', async () => {
      const { db, now, ids, remaining } = await seed();
      const relay = new OutboxRelay({
        db,
        subscribers: [],
        signingKey: KEYS.privateKey,
        logger: silentLogger(),
        clock: () => now,
        retentionDays: 7,
      });
      expect(await relay.purgePublished()).toBe(1);
      expect(await remaining()).toEqual(
        [ids.recentPublished!, ids.oldPending!, ids.oldDead!].sort(),
      );
    });

    it('defaults to 7 days and runs on the relay timer', async () => {
      const { db, now, ids, remaining } = await seed();
      const relay = new OutboxRelay({
        db,
        subscribers: [],
        signingKey: KEYS.privateKey,
        logger: silentLogger(),
        clock: () => now,
        intervalMs: 10,
      });
      relay.start();
      closers.push(async () => relay.stop());
      const deadline = Date.now() + 5000;
      while ((await remaining()).includes(ids.oldPublished!) && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(await remaining()).not.toContain(ids.oldPublished!);
      expect(await remaining()).toContain(ids.recentPublished!);
    });
  });
});
