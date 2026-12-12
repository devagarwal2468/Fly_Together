import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { createTokenIssuer, type Database } from '@ft/platform';
import { silentLogger } from '@ft/platform/testing';
import { buildApp } from '../../src/app';
import { loadSigningKeys, type SigningKeys } from '../../src/keys';
import { createDrizzleStore } from '../../src/repositories/drizzle';
import { createArgon2Hasher } from '../../src/services/password-hasher';
import { ensureAdmin } from '../../src/services/bootstrap-admin';
import { createSmsSetup, type DevSmsOutbox } from '../../src/services/sms';
import { migratedTestDb } from './db';

export const ADMIN = { email: 'ops@example.com', password: 'operations desk passphrase' };

export interface TestApp {
  app: FastifyInstance;
  db: Database;
  keys: SigningKeys;
  /** Every response body seen through `call`, for global leak assertions. */
  bodies: string[];
  /** Codes sent through the log-only SMS adapter (undefined in production composition). */
  devOutbox: DevSmsOutbox | undefined;
  call(opts: InjectOptions): Promise<LightMyRequestResponse>;
  close(): Promise<void>;
}

/** buildApp over in-memory PGlite with the committed migrations and the real argon2 hasher. */
export async function createTestApp(
  opts: { trustProxy?: boolean; nodeEnv?: 'test' | 'production' } = {},
): Promise<TestApp> {
  const { db, close } = await migratedTestDb();
  const keys = await loadSigningKeys({ nodeEnv: 'test', dataDir: 'memory://' });
  const hasher = createArgon2Hasher();
  const store = createDrizzleStore(db);
  await ensureAdmin({ store, hasher, logger: silentLogger() }, ADMIN);
  const sms = createSmsSetup({ nodeEnv: opts.nodeEnv ?? 'test', logger: silentLogger() });
  const app = await buildApp({
    logger: silentLogger(),
    store,
    hasher,
    tokenIssuer: createTokenIssuer({ privateKey: keys.privateKey, kid: keys.kid, ttlSeconds: 900 }),
    publicKey: keys.publicKey,
    jwks: keys.jwks,
    refreshTokenTtlDays: 30,
    policyVersion: '2026-12-12',
    hashIp: (ip) => `hash-of-${ip}`.padEnd(64, '0').slice(0, 64),
    readinessCheck: async () => true,
    trustProxy: opts.trustProxy ?? false,
    throttleSecret: 'test-login-throttle-secret-0123456789',
    sms: sms.sender,
    devSmsOutbox: sms.devOutbox,
    phoneOtpSecret: 'test-phone-otp-secret-0123456789abcdef',
  });
  await app.ready();
  const bodies: string[] = [];
  return {
    app,
    db,
    keys,
    bodies,
    devOutbox: sms.devOutbox,
    async call(opts) {
      const res = await app.inject(opts);
      bodies.push(res.body);
      return res;
    },
    async close() {
      await app.close();
      await close();
    },
  };
}
