import { createHmac, generateKeyPairSync, randomUUID, type KeyObject } from 'node:crypto';
import { describe, expect, it, afterEach } from 'vitest';
import type { EventType } from '@ft/contracts';
import { createHttpServer } from '../../src/http';
import { registerEventConsumer } from '../../src/consumer';
import { processedEvents } from '../../src/outbox';
import { signPayload } from '../../src/signing';
import { createTestDb, silentLogger } from '../../src/testing';

// F9: every producer signs with its own Ed25519 private key; the consumer holds public keys only.
const pair = () => generateKeyPairSync('ed25519');
const PAIRS = {
  identity: pair(),
  groups: pair(),
  notifications: pair(),
  'identity-v2': pair(),
  anyone: pair(),
};
const KEYS = Object.fromEntries(
  Object.entries(PAIRS).map(([source, p]) => [source, p.privateKey]),
) as Record<keyof typeof PAIRS, KeyObject>;
const PUBLIC = Object.fromEntries(
  Object.entries(PAIRS).map(([source, p]) => [source, [p.publicKey]]),
) as Record<keyof typeof PAIRS, KeyObject[]>;
const sourceOf = (body: string): string => {
  try {
    return (JSON.parse(body) as { source: string }).source;
  } catch {
    return 'identity';
  }
};
const keyFor = (body: string) => KEYS[sourceOf(body) as keyof typeof KEYS] ?? KEYS.identity;
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function build(
  allowedSources?: Partial<Record<EventType, string[]>>,
  verifyKeys: Record<string, KeyObject[]> = PUBLIC,
) {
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
    verifyKeys,
    handle: async (e) => void handled.push(e.id),
    ...(allowedSources ? { allowedSources } : {}),
  });
  await app.ready();
  closers.push(() => app.close());
  return { app, handled, db };
}

const post = (body: string, sig: string = signPayload(keyFor(body), body)) => ({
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
    expect((await app.inject(post(event, ''))).statusCode).toBe(401);
  });

  it('answers 400 (not 500) for signed but malformed JSON', async () => {
    const { app } = await build();
    const res = await app.inject(post('{"id": oops'));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });

  // F9: the declared source must be one allowed to produce that event type.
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

  // F9: one key per producer. A consumer verifies with the key of the source the event claims,
  // so a producer's key cannot be used to forge another producer's events.
  describe('per-producer keys', () => {
    const erasedBody = (id: string = randomUUID()) =>
      JSON.stringify({
        id,
        type: 'user.erased',
        occurredAt: '2026-12-12T10:00:00.000Z',
        source: 'identity',
        payload: { userId: 'victim', recipientUserIds: [] },
      });

    it("refuses an event claiming source identity but signed with groups' key: 401, not handled, not recorded", async () => {
      const { app, handled, db } = await build();
      const body = erasedBody();
      const res = await app.inject(post(body, signPayload(KEYS.groups, body)));
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHENTICATED');
      expect(handled).toHaveLength(0);
      expect(await db.select().from(processedEvents)).toHaveLength(0);
    });

    it("accepts the same event signed with identity's key", async () => {
      const { app, handled } = await build();
      const body = erasedBody();
      const res = await app.inject(post(body, signPayload(KEYS.identity, body)));
      expect(res.statusCode).toBe(200);
      expect(handled).toHaveLength(1);
    });

    it('refuses a source the consumer holds no key for (least privilege: groups only holds identity keys)', async () => {
      const { app, handled } = await build(undefined, { identity: PUBLIC.identity });
      const created = JSON.stringify({
        id: randomUUID(),
        type: 'group.created',
        occurredAt: '2026-12-12T10:00:00.000Z',
        source: 'groups',
        payload: {
          groupId: 'g1',
          route: 'BLR → DEL',
          recipientUserIds: ['u1'],
          createdBy: 'u1',
          travelDate: '2027-10-27',
        },
      });
      expect((await app.inject(post(created))).statusCode).toBe(401);
      // identity's key cannot vouch for a groups event either.
      expect(
        (await app.inject(post(created, signPayload(KEYS.identity, created)))).statusCode,
      ).toBe(401);
      expect(handled).toHaveLength(0);
    });

    it('accepts both keys of a source during rotation, and nothing else', async () => {
      const next = pair();
      const { app, handled } = await build(undefined, {
        identity: [PAIRS.identity.publicKey, next.publicKey],
      });
      const a = erasedBody();
      const b = erasedBody();
      expect((await app.inject(post(a, signPayload(KEYS.identity, a)))).statusCode).toBe(200);
      expect((await app.inject(post(b, signPayload(next.privateKey, b)))).statusCode).toBe(200);
      const c = erasedBody();
      expect((await app.inject(post(c, signPayload(pair().privateKey, c)))).statusCode).toBe(401);
      expect(handled).toHaveLength(2);
    });
  });

  // F9 (closed): what a consumer holds is every producer's *public* key. With all of them in hand
  // (notifications' position: identity + groups) it still cannot make a signature any consumer
  // accepts, so a compromised consumer cannot forge user.erased into groups.
  describe('a service holding every public key cannot forge', () => {
    const forgedErase = () =>
      JSON.stringify({
        id: randomUUID(),
        type: 'user.erased',
        occurredAt: new Date().toISOString(),
        source: 'identity',
        payload: { userId: 'victim', recipientUserIds: [] },
      });
    // Everything an attacker inside notifications can read from its own configuration.
    const stolen = Object.values(PUBLIC).flat();
    const encodings = (k: KeyObject) => [
      k.export({ type: 'spki', format: 'der' }),
      k.export({ type: 'spki', format: 'der' }).toString('base64'),
      k.export({ type: 'spki', format: 'pem' }).toString(),
    ];

    it('holds no private key: none of the public keys can sign', () => {
      for (const k of stolen) {
        expect(k.type).toBe('public');
        expect(() => signPayload(k, forgedErase())).toThrow();
      }
    });

    it('every attempt is refused with 401, and nothing is handled or recorded', async () => {
      const { app, handled, db } = await build();
      const now = Date.now();
      const attempts: Array<[string, string]> = [];
      for (const k of stolen) {
        for (const secret of encodings(k)) {
          // The old scheme: HMAC keyed with the verification key the consumer holds.
          const body = forgedErase();
          const mac = createHmac('sha256', secret).update(`${now}.${body}`).digest('hex');
          attempts.push([body, `t=${now},v1=${mac}`]);
          // The same bytes presented as a v2 value.
          const body2 = forgedErase();
          const mac2 = createHmac('sha512', secret).update(`${now}\n${body2}`).digest('base64url');
          attempts.push([body2, `t=${now},v2=${mac2}`]);
        }
      }
      // Its own (or any fresh) Ed25519 key: a valid signature, but not identity's.
      const own = forgedErase();
      attempts.push([own, signPayload(pair().privateKey, own)]);
      // A genuine identity signature moved onto a different body.
      const genuine = signPayload(KEYS.identity, forgedErase());
      attempts.push([forgedErase(), genuine]);

      for (const [body, sig] of attempts) {
        const res = await app.inject(post(body, sig));
        expect(res.statusCode, sig.slice(0, 40)).toBe(401);
      }
      expect(handled).toHaveLength(0);
      expect(await db.select().from(processedEvents)).toHaveLength(0);
    });
  });
});
