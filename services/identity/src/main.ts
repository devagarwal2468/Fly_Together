import { fileURLToPath } from 'node:url';
import {
  createLogger,
  createTokenIssuer,
  eventKeyFingerprint,
  installGracefulShutdown,
  openDatabase,
  OutboxRelay,
} from '@ft/platform';
import { buildApp } from './app';
import { loadIdentityConfig } from './config';
import { loadSigningKeys } from './keys';
import { createDrizzleStore } from './repositories/drizzle';
import { ensureAdmin } from './services/bootstrap-admin';
import { createIpHasher } from './services/ip-hash';
import { createArgon2Hasher } from './services/password-hasher';

/** Same relative location from src/main.ts (tsx) and dist/main.js (bundled). */
const MIGRATIONS_FOLDER = fileURLToPath(new URL('../drizzle', import.meta.url));

/** Composition root: config → logger → db → migrate → buildApp → relay → listen. */
async function main(): Promise<void> {
  const config = loadIdentityConfig();
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === 'development' && process.stdout.isTTY === true,
  });

  const database = await openDatabase({
    ...(config.DATABASE_URL ? { databaseUrl: config.DATABASE_URL } : {}),
    pgliteDir: config.PGLITE_DIR,
    serviceName: config.SERVICE_NAME,
  });
  await database.migrate(MIGRATIONS_FOLDER);
  logger.info({ kind: database.kind }, 'database migrated');

  const keys = await loadSigningKeys({
    pem: config.JWT_PRIVATE_KEY,
    nodeEnv: config.NODE_ENV,
    dataDir: config.PGLITE_DIR,
  });
  const store = createDrizzleStore(database.db);
  const hasher = createArgon2Hasher();

  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) {
    await ensureAdmin(
      { store, hasher, logger },
      { email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD },
    );
  }

  const app = await buildApp({
    logger,
    store,
    hasher,
    tokenIssuer: createTokenIssuer({
      privateKey: keys.privateKey,
      kid: keys.kid,
      ttlSeconds: config.ACCESS_TOKEN_TTL_SECONDS,
    }),
    publicKey: keys.publicKey,
    jwks: keys.jwks,
    refreshTokenTtlDays: config.REFRESH_TOKEN_TTL_DAYS,
    policyVersion: config.POLICY_VERSION,
    // Both roots are IDENTITY_HASH_SECRET, never the event key (F9); HKDF labels keep them apart.
    hashIp: createIpHasher(config.IDENTITY_HASH_SECRET),
    throttleSecret: config.IDENTITY_HASH_SECRET,
    trustProxy: config.TRUST_PROXY,
    readinessCheck: () => database.ping(),
  });

  // With no subscribers the relay would mark every event "published" without delivering it,
  // so events are kept pending until a subscriber is configured. Config guarantees a signing key
  // whenever there are subscribers.
  let relay: OutboxRelay | undefined;
  if (config.EVENT_SIGNING_KEY && config.EVENT_SUBSCRIBERS.length > 0) {
    relay = new OutboxRelay({
      db: database.db,
      subscribers: config.EVENT_SUBSCRIBERS,
      signingKey: config.EVENT_SIGNING_KEY,
      logger,
      retentionDays: config.OUTBOX_RETENTION_DAYS,
      deadLetterRetentionDays: config.DEAD_LETTER_RETENTION_DAYS,
    });
    relay.start();
    logger.info({ key: eventKeyFingerprint(config.EVENT_SIGNING_KEY) }, 'event relay started');
  } else {
    logger.warn('EVENT_SUBSCRIBERS is empty: events stay in the outbox until one is configured');
  }

  // Throttle rows untouched for a day hold no useful state; delete them hourly.
  const throttlePurge = setInterval(() => {
    const now = new Date();
    store.loginThrottle
      .purgeStale(new Date(now.getTime() - 24 * 3_600_000), now)
      .catch((err: unknown) => logger.error({ err }, 'login throttle purge failed'));
  }, 3_600_000).unref();

  installGracefulShutdown(app, async () => {
    clearInterval(throttlePurge);
    relay?.stop();
    await database.close();
  });
  await app.listen({ host: config.HOST, port: config.PORT });
  logger.info({ kid: keys.kid }, 'identity service ready');
}

main().catch((err: unknown) => {
  process.stderr.write(
    `identity failed to start: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
