import { randomUUID } from 'node:crypto';
import { describe, expect, it, afterEach } from 'vitest';
import type { EventType } from '@ft/contracts';
import { createHttpServer } from '../../src/http';
import { registerEventConsumer } from '../../src/consumer';
import { processedEvents } from '../../src/outbox';
import { signPayload } from '../../src/signing';
import { createTestDb, silentLogger } from '../../src/testing';

const SECRET = 'y'.repeat(32);
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function build(allowedSources?: Partial<Record<EventType, string[]>>) {
  const { db, close } = await createTestDb({ processed_events: processedEvents });
  closers.push(close);
  const handled: string[] = [];
  const app = await createHttpServer({
    serviceName: 't',
    logger: silentLogger(),
    readinessCheck: async () => true,
  });
  registerEventConsumer(app, {
    db,
    secret: SECRET,
    handle: async (e) => void handled.push(e.id),
    ...(allowedSources ? { allowedSources } : {}),
  });
  await app.ready();
  closers.push(() => app.close());
  return { app, handled, db };
}

const post = (body: string, sig = signPayload(SECRET, body)) => ({
  method: 'POST' as const,
  url: '/internal/events',
  headers: { 'content-type': 'application/json', 'x-ft-signature': sig },
  payload: body,
});

describe('registerEventConsumer', () => {
  const event = JSON.stringify({
    id: '7f1c0e1e-2b8a-4c55-9d61-3f0d3b8f2a10',
    type: 'user.registered',
    occurredAt: '2026-12-12T10:00:00.000Z',
    source: 'identity',
    payload: { userId: 'u1', name: 'A', recipientUserIds: ['u1'] },
  });

  it('handles a signed event once and reports duplicates', async () => {
    const { app, handled } = await build();
    expect((await app.inject(post(event))).json()).toEqual({ ok: true, duplicate: false });
    expect((await app.inject(post(event))).json()).toEqual({ ok: true, duplicate: true });
    expect(handled).toHaveLength(1);
  });

  it('rejects unsigned events with 401', async () => {
    const { app } = await build();
    expect((await app.inject(post(event, 't=1,v1=00'))).statusCode).toBe(401);
  });

  it('answers 400 (not 500) for signed but malformed JSON', async () => {
    const { app } = await build();
    const res = await app.inject(post('{"id": oops'));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });

  // F9: every service holds the same HMAC secret, so the signature alone does not say who sent
  // an event. The declared source must be one allowed to produce that event type.
  describe('event sources', () => {
    const erased = (source: string, id: string = randomUUID()) =>
      JSON.stringify({
        id,
        type: 'user.erased',
        occurredAt: '2026-12-12T10:00:00.000Z',
        source,
        payload: { userId: 'victim', recipientUserIds: [] },
      });
    const created = (source: string) =>
      JSON.stringify({
        id: randomUUID(),
        type: 'group.created',
        occurredAt: '2026-12-12T10:00:00.000Z',
        source,
        payload: {
          groupId: 'g1',
          route: 'BLR → DEL',
          recipientUserIds: ['u1'],
          createdBy: 'u1',
          travelDate: '2027-10-27',
        },
      });

    it('by default refuses a user.erased forged by another service: 403, not handled, not recorded', async () => {
      const { app, handled, db } = await build();
      const id = randomUUID();
      const res = await app.inject(post(erased('notifications', id)));
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
      expect(handled).toHaveLength(0);
      expect(await db.select().from(processedEvents)).toHaveLength(0);
      // The genuine event with the same id is still processed afterwards.
      expect((await app.inject(post(erased('identity', id)))).statusCode).toBe(200);
      expect(handled).toEqual([id]);
    });

    it('by default accepts user.* only from identity and group.* only from groups', async () => {
      const { app, handled } = await build();
      expect((await app.inject(post(event))).statusCode).toBe(200); // user.registered from identity
      expect((await app.inject(post(created('groups')))).statusCode).toBe(200);
      expect((await app.inject(post(created('identity')))).statusCode).toBe(403);
      expect((await app.inject(post(erased('groups')))).statusCode).toBe(403);
      expect(handled).toHaveLength(2);
    });

    it('uses the allowedSources map instead of the defaults when one is given', async () => {
      const { app } = await build({ 'user.erased': ['identity-v2'] });
      expect((await app.inject(post(erased('identity-v2')))).statusCode).toBe(200);
      expect((await app.inject(post(erased('identity')))).statusCode).toBe(403);
      // Types without an entry are not restricted by an explicit map.
      expect((await app.inject(post(created('anyone')))).statusCode).toBe(200);
    });
  });
});
