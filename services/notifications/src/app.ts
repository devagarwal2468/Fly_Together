import type { FastifyInstance } from 'fastify';
import {
  createHttpServer,
  registerEventConsumer,
  type Database,
  type EventVerifyKeys,
  type Logger,
  type TokenVerifier,
} from '@ft/platform';
import { buildChannels, type NotificationChannel } from './channels';
import { DrizzleNotificationsRepository } from './repositories/notifications-repository';
import { NotificationService } from './services/notification-service';
import { notificationRoutes } from './routes/notifications';

export interface AppDeps {
  db: Database;
  logger: Logger;
  verifyToken: TokenVerifier;
  /** Keys of the producers notifications accepts events from (F9: identity and groups). */
  eventVerifyKeys: EventVerifyKeys;
  /** Overrides the default channel set (in-app + flagged log channels). */
  channels?: NotificationChannel[];
  emailLog?: boolean;
  smsLog?: boolean;
  clock?: () => Date;
  readinessCheck?: () => Promise<boolean>;
}

/** Composes the notifications service from injected dependencies (used by main.ts and tests). */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = await createHttpServer({
    serviceName: 'notifications',
    logger: deps.logger,
    readinessCheck: deps.readinessCheck ?? (async () => true),
  });

  const repo = new DrizzleNotificationsRepository(deps.db);
  const channels =
    deps.channels ??
    buildChannels({
      repo,
      logger: deps.logger,
      emailLog: deps.emailLog ?? false,
      smsLog: deps.smsLog ?? false,
    });
  const service = new NotificationService({
    repo,
    channels,
    ...(deps.clock ? { clock: deps.clock } : {}),
  });

  registerEventConsumer(app, {
    db: deps.db,
    verifyKeys: deps.eventVerifyKeys,
    handle: (event, tx) => service.handleEvent(event, tx),
  });
  notificationRoutes(app, { service, verifyToken: deps.verifyToken });

  return app;
}
