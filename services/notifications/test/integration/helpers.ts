import { randomUUID, type KeyObject } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { generateKeyPair } from 'jose';
import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_EVENT_SOURCES,
  type DomainEvent,
  type EventType,
  type PayloadOf,
} from '@ft/contracts';
import { createLocalVerifier, createTokenIssuer, signPayload } from '@ft/platform';
import { createEventKeyPair, createTestDb, silentLogger } from '@ft/platform/testing';
import * as schema from '../../src/db/schema';
import { buildApp } from '../../src/app';

/** identity's and groups' event key pairs (F9: one per producer; notifications gets public keys). */
const IDENTITY_KEYS = createEventKeyPair();
const GROUPS_KEYS = createEventKeyPair();
/** Private keys, to sign test events as identity or groups. */
export const SECRET = IDENTITY_KEYS.privateKey;
export const GROUPS_SECRET = GROUPS_KEYS.privateKey;
const KEYS: Record<string, KeyObject> = { identity: SECRET, groups: GROUPS_SECRET };
const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export async function setupApp() {
  const { db, close } = await createTestDb(schema, { migrationsFolder });
  const { privateKey, publicKey } = await generateKeyPair('EdDSA');
  const issuer = createTokenIssuer({ privateKey, kid: 'test', ttlSeconds: 900 });
  const app = await buildApp({
    db,
    logger: silentLogger(),
    verifyToken: createLocalVerifier(publicKey),
    eventVerifyKeys: { identity: [IDENTITY_KEYS.publicKey], groups: [GROUPS_KEYS.publicKey] },
  });
  await app.ready();
  const tokenFor = async (sub: string, role: 'USER' | 'ADMIN' = 'USER') =>
    (await issuer.issue({ sub, role, name: sub })).token;
  return {
    app,
    db,
    tokenFor,
    close: async () => {
      await app.close();
      await close();
    },
  };
}

export function makeEvent<T extends EventType>(type: T, payload: PayloadOf<T>): DomainEvent {
  return {
    id: randomUUID(),
    type,
    occurredAt: new Date().toISOString(),
    // The real producer of this type (user.* identity, group.* groups): consumers refuse others.
    source: DEFAULT_EVENT_SOURCES[type][0]!,
    payload,
  } as DomainEvent;
}

export function postEvent(
  app: FastifyInstance,
  body: unknown,
  opts: { signature?: string | null; secret?: KeyObject } = {},
) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  // By default each event is signed with the key of the producer it names.
  let source: string | undefined;
  try {
    source = (JSON.parse(raw) as { source?: string }).source;
  } catch {
    source = undefined;
  }
  const key = opts.secret ?? KEYS[source ?? 'identity'] ?? SECRET;
  const sig = opts.signature === undefined ? signPayload(key, raw) : opts.signature;
  if (sig !== null) headers['x-ft-signature'] = sig;
  return app.inject({ method: 'POST', url: '/internal/events', headers, payload: raw });
}

export const GROUP = '0b9a8c1e-1111-4222-8333-444455556666';
export const quoteAdded = (recipientUserIds: string[]) =>
  makeEvent('group.quote_added', {
    groupId: GROUP,
    route: 'BLR → DEL',
    recipientUserIds,
    quoteId: 'q1',
    airline: 'IndiGo',
    farePerSeat: 485_000,
    validUntil: '2026-12-20T12:30:00.000Z',
  });
