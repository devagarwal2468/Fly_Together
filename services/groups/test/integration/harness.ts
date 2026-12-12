import { randomUUID } from 'node:crypto';
import { generateKeyPair } from 'jose';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { createLocalVerifier, createTokenIssuer, type Database } from '@ft/platform';
import { createEventKeyPair, createTestDb, silentLogger } from '@ft/platform/testing';
import * as schema from '../../src/db/schema';
import { MIGRATIONS_FOLDER } from '../../src/db/migrations';
import { DEFAULT_RULES, type GroupRules } from '../../src/config';
import { buildApp } from '../../src/app';
import { SimulatedCommitmentProvider } from '../../src/services/payment';
import { NOW, TestClock } from '../helpers';

/** identity's event key pair: tests sign with the private key, groups holds the public key (F9). */
export const IDENTITY_EVENT_KEYS = createEventKeyPair();
/** identity's private event key, to sign test events as identity. */
export const EVENT_SECRET = IDENTITY_EVENT_KEYS.privateKey;

export interface TestUser {
  id: string;
  name: string;
  role: 'USER' | 'ADMIN';
  token: string;
}

export interface Harness {
  app: FastifyInstance;
  db: Database;
  clock: TestClock;
  close(): Promise<void>;
  /** A traveller whose token says the phone is verified (pv: true), like every real member. */
  user(name?: string): Promise<TestUser>;
  /** pv: false: has not verified a mobile number (F6). */
  unverifiedUser(name?: string): Promise<TestUser>;
  /** A token without any pv claim (issued before the claim existed). */
  legacyUser(name?: string): Promise<TestUser>;
  admin(name?: string): Promise<TestUser>;
  call(
    who: TestUser | undefined,
    method: InjectOptions['method'],
    url: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<LightMyRequestResponse>;
}

export async function startHarness(rules: Partial<GroupRules> = {}): Promise<Harness> {
  const { db, close } = await createTestDb(schema, { migrationsFolder: MIGRATIONS_FOLDER });
  const { privateKey, publicKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519' });
  const issuer = createTokenIssuer({ privateKey, kid: 'test', ttlSeconds: 900 });
  const clock = new TestClock(NOW);
  const app = await buildApp({
    db,
    logger: silentLogger(),
    verifier: createLocalVerifier(publicKey),
    rules: { ...DEFAULT_RULES, ...rules },
    clock: clock.fn,
    payments: new SimulatedCommitmentProvider(),
    eventVerifyKeys: { identity: [IDENTITY_EVENT_KEYS.publicKey] },
  });
  await app.ready();

  /** pv: 'absent' mints a token without the claim (as issued before it existed). */
  const mint = async (
    name: string,
    role: 'USER' | 'ADMIN',
    pv: boolean | 'absent' = true,
  ): Promise<TestUser> => {
    const id = randomUUID();
    const claims = { sub: id, role, name, ...(pv === 'absent' ? {} : { pv }) };
    const { token } = await issuer.issue(claims);
    return { id, name, role, token };
  };

  return {
    app,
    db,
    clock,
    async close() {
      await app.close();
      await close();
    },
    user: (name = 'Asha Rawat') => mint(name, 'USER'),
    unverifiedUser: (name = 'Asha Rawat') => mint(name, 'USER', false),
    legacyUser: (name = 'Asha Rawat') => mint(name, 'USER', 'absent'),
    admin: (name = 'Ops Admin') => mint(name, 'ADMIN'),
    call(who, method, url, body, headers = {}) {
      return app.inject({
        method,
        url,
        headers: { ...(who ? { authorization: `Bearer ${who.token}` } : {}), ...headers },
        ...(body !== undefined ? { payload: body as InjectOptions['payload'] } : {}),
      });
    },
  };
}

export const createBody = (overrides: Record<string, unknown> = {}) => ({
  originCode: 'BLR',
  destinationCode: 'DEL',
  travelDate: '2027-03-10',
  seats: 2,
  maxAcceptableFare: 500_000,
  contactPhone: '9876543210',
  ...overrides,
});

export const quoteBody = (overrides: Record<string, unknown> = {}) => ({
  airline: 'IndiGo',
  farePerSeat: 450_000,
  validUntil: '2027-02-01T23:59:00+05:30',
  ...overrides,
});

export const confirmBody = (n: number, base = 'Asha Rawat') => ({
  decision: 'CONFIRM',
  passengers: Array.from({ length: n }, (_, i) => ({
    fullName: i === 0 ? base : `${base} ${String.fromCharCode(65 + i)}`,
  })),
  namesMatchGovernmentId: true,
});
