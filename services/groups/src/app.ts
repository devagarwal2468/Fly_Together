import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import {
  createHttpServer,
  registerEventConsumer,
  type Database,
  type Logger,
  type TokenVerifier,
} from '@ft/platform';
import { handleIncomingEvent } from './services/event-handlers';
import type { GroupRules } from './config';
import { createDrizzleUnitOfWork } from './repositories/unit-of-work';
import { drizzleIdempotencyStore } from './repositories/idempotency-store';
import { createServices } from './services';
import { IdempotencyService } from './services/idempotency';
import { SimulatedCommitmentProvider, type PaymentProvider } from './services/payment';
import { publicRoutes } from './routes/public';
import { memberRoutes } from './routes/member';
import { adminRoutes } from './routes/admin';

export const SERVICE_NAME = 'groups';

export interface AppDeps {
  db: Database;
  logger: Logger;
  verifier: TokenVerifier;
  rules: GroupRules;
  clock?: () => Date;
  payments?: PaymentProvider;
  readinessCheck?: () => Promise<boolean>;
  /** HMAC secret for /internal/events. When absent the consumer endpoint is not mounted. */
  eventSigningSecret?: string;
}

/** Composes the HTTP app from its dependencies. No I/O happens here beyond what deps provide. */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const clock = deps.clock ?? (() => new Date());
  const services = createServices({
    uow: createDrizzleUnitOfWork(deps.db, clock),
    rules: deps.rules,
    clock,
    payments: deps.payments ?? new SimulatedCommitmentProvider(),
  });
  const idem = new IdempotencyService(drizzleIdempotencyStore(deps.db, clock));

  const app = await createHttpServer({
    serviceName: SERVICE_NAME,
    logger: deps.logger,
    readinessCheck:
      deps.readinessCheck ??
      (async () => {
        await deps.db.execute(sql`select 1`);
        return true;
      }),
  });

  await app.register(publicRoutes(services, deps.verifier));
  await app.register(memberRoutes(services, deps.verifier, idem));
  await app.register(adminRoutes(services, deps.verifier));
  if (deps.eventSigningSecret) {
    registerEventConsumer(app, {
      db: deps.db,
      secret: deps.eventSigningSecret,
      handle: handleIncomingEvent,
    });
  }
  return app;
}
