import { fileURLToPath } from 'node:url';
import {
  createJwksVerifier,
  createLogger,
  eventVerifyKeyFingerprints,
  installGracefulShutdown,
  openDatabase,
  purgeProcessedEvents,
  startProcessedEventsPurge,
} from '@ft/platform';
import { loadNotificationsConfig } from './config';
import { buildApp } from './app';

/** Composition root: config → logger → db → migrate → buildApp → listen. */
async function main(): Promise<void> {
  const config = loadNotificationsConfig();
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: process.env.LOG_PRETTY === 'true',
  });

  const database = await openDatabase({
    serviceName: config.SERVICE_NAME,
    ...(config.DATABASE_URL ? { databaseUrl: config.DATABASE_URL } : {}),
    pgliteDir: config.PGLITE_DIR,
    logger,
  });
  // src/main.ts and dist/main.js both sit one level below the service root.
  await database.migrate(fileURLToPath(new URL('../drizzle', import.meta.url)));
  logger.info({ db: database.kind }, 'database ready');

  // Public keys only (F9); fingerprints let operators check a rotation without printing keys.
  logger.info(
    { verifyKeys: eventVerifyKeyFingerprints(config.EVENT_VERIFY_KEYS) },
    'event verify keys loaded',
  );

  const app = await buildApp({
    db: database.db,
    logger,
    verifyToken: createJwksVerifier(config.JWKS_URL),
    eventVerifyKeys: config.EVENT_VERIFY_KEYS,
    emailLog: config.NOTIFY_EMAIL_LOG,
    smsLog: config.NOTIFY_SMS_LOG,
    readinessCheck: () => database.ping(),
  });

  // F15: consumer dedupe rows outlive every redelivery window, then go (hourly).
  const stopProcessedPurge = startProcessedEventsPurge({
    purge: (before) => purgeProcessedEvents(database.db, before),
    clock: () => new Date(),
    retentionDays: config.PROCESSED_EVENTS_RETENTION_DAYS,
    logger,
  });

  installGracefulShutdown(app, async () => {
    stopProcessedPurge();
    await database.close();
  });
  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((err: unknown) => {
  process.stderr.write(`notifications failed to start: ${String(err)}\n`);
  process.exit(1);
});
