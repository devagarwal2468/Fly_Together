import {
  createJwksVerifier,
  createLogger,
  installGracefulShutdown,
  openDatabase,
  OutboxRelay,
  purgeProcessedEvents,
  startProcessedEventsPurge,
} from '@ft/platform';
import { buildApp } from './app';
import { eventVerifyKeysFor, loadGroupsConfig, rulesFromConfig } from './config';
import { MIGRATIONS_FOLDER } from './db/migrations';
import { SimulatedCommitmentProvider } from './services/payment';
import { expireStaleQuotes } from './repositories/drizzle';
import { purgeIdempotencyKeys } from './repositories/idempotency-store';
import { startIdempotencyPurge } from './services/idempotency-purge';
import { startPeriodicJob } from './services/periodic-job';

/** How often expired Idempotency-Key rows (older than 48 h) are deleted. */
const MAINTENANCE_INTERVAL_MS = 60 * 60_000;

/** Composition root: config → logger → db → migrate → buildApp → relay → listen. */
async function main(): Promise<void> {
  const config = loadGroupsConfig();
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: config.NODE_ENV === 'development' && process.stdout.isTTY,
  });
  const database = await openDatabase({
    databaseUrl: config.DATABASE_URL,
    pgliteDir: config.PGLITE_DIR,
    serviceName: config.SERVICE_NAME,
  });
  await database.migrate(config.MIGRATIONS_DIR ?? MIGRATIONS_FOLDER);
  logger.info({ kind: database.kind }, 'database ready');

  const verify = eventVerifyKeysFor(config);
  if (verify.legacy) {
    logger.warn(
      'EVENT_VERIFY_KEYS is empty: verifying identity events with the shared EVENT_SIGNING_SECRET (development only)',
    );
  }

  const app = await buildApp({
    db: database.db,
    logger,
    verifier: createJwksVerifier(config.JWKS_URL),
    rules: rulesFromConfig(config),
    payments: new SimulatedCommitmentProvider(),
    readinessCheck: () => database.ping(),
    eventVerifyKeys: verify.keys,
  });

  const relay = new OutboxRelay({
    db: database.db,
    subscribers: config.EVENT_SUBSCRIBERS,
    secret: config.EVENT_SIGNING_SECRET,
    logger,
    deadLetterRetentionDays: config.DEAD_LETTER_RETENTION_DAYS,
  });
  if (config.EVENT_SUBSCRIBERS.length > 0) relay.start();
  else
    logger.warn(
      'EVENT_SUBSCRIBERS is empty: events stay in the outbox until a subscriber is configured',
    );

  const stopPurge = startIdempotencyPurge({
    purge: (before) => purgeIdempotencyKeys(database.db, before),
    clock: () => new Date(),
    intervalMs: MAINTENANCE_INTERVAL_MS,
    logger,
  });
  // Bookkeeping only: reads already hide expired quotes and write paths refuse them.
  const stopQuoteExpiry = startPeriodicJob({
    name: 'expire stale quotes',
    run: () => expireStaleQuotes(database.db, new Date()),
    intervalMs: MAINTENANCE_INTERVAL_MS,
    logger,
  });

  // F15: consumer dedupe rows outlive every redelivery window, then go.
  const stopProcessedPurge = startProcessedEventsPurge({
    purge: (before) => purgeProcessedEvents(database.db, before),
    clock: () => new Date(),
    retentionDays: config.PROCESSED_EVENTS_RETENTION_DAYS,
    intervalMs: MAINTENANCE_INTERVAL_MS,
    logger,
  });

  installGracefulShutdown(app, async () => {
    stopProcessedPurge();
    stopQuoteExpiry();
    stopPurge();
    relay.stop();
    await database.close();
  });
  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((err: unknown) => {
  // Logger may not exist yet (bad config); stderr is the only safe channel.
  process.stderr.write(`groups service failed to start: ${(err as Error).message}\n`);
  process.exit(1);
});
