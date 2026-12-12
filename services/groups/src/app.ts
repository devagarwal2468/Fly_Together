import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import {
  createHttpServer,
  registerEventConsumer,
  type Database,
  type EventVerifyKeys,
  type Logger,
  type TokenVerifier,
} from '@ft/platform';
import { createEventHandler } from './services/event-handlers';
import { refuseErasedActors } from './routes/http';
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
  /**
   * Keys of the producers groups accepts events from (F9: `{ identity: [key] }`). When absent the
   * consumer endpoint is not mounted.
   */
  eventVerifyKeys?: EventVerifyKeys;
}

/** Composes the HTTP app from its dependencies. No I/O happens here beyond what deps provide. */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const clock = deps.clock ?? (() => new Date());
  const uow = createDrizzleUnitOfWork(deps.db, clock);
  const payments = deps.payments ?? new SimulatedCommitmentProvider();
  const services = createServices({ uow, rules: deps.rules, clock, payments });
  const refuseErased = refuseErasedActors(uow.read.erasedUsers);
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

  await app.register(publicRoutes(services, deps.verifier, refuseErased));
  await app.register(memberRoutes(services, deps.verifier, idem, refuseErased));
  await app.register(adminRoutes(services, deps.verifier, idem, refuseErased));
  if (deps.eventVerifyKeys) {
    registerEventConsumer(app, {
      db: deps.db,
      verifyKeys: deps.eventVerifyKeys,
      handle: createEventHandler({ clock, payments }),
    });
  }
  return app;
}
