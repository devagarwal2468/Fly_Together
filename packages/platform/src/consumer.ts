import type { FastifyInstance } from 'fastify';
import { DEFAULT_EVENT_SOURCES, DomainEvent, type EventType } from '@ft/contracts';
import type { Database } from './db';
import { processedEvents } from './outbox';
import { verifySignature } from './signing';
import { ForbiddenError, UnauthenticatedError, ValidationError } from './errors';

export type EventHandler = (
  event: DomainEvent,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
) => Promise<void>;

/** Allowed producers per event type. A type without an entry accepts any source. */
export type AllowedEventSources = Partial<Record<EventType, readonly string[]>>;

/**
 * Registers POST /internal/events. Verifies the HMAC signature, validates the envelope, checks
 * that the declared source may produce that event type (403 otherwise, nothing recorded), and
 * runs the handler exactly once per event id (dedupe row written in the same transaction).
 *
 * `allowedSources` defaults to DEFAULT_EVENT_SOURCES (user.* from identity, group.* from groups).
 * A map passed in replaces the defaults entirely.
 */
export function registerEventConsumer(
  app: FastifyInstance,
  opts: {
    db: Database;
    secret: string;
    handle: EventHandler;
    allowedSources?: AllowedEventSources;
  },
): void {
  const allowedSources = opts.allowedSources ?? DEFAULT_EVENT_SOURCES;
  app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) =>
      done(null, body),
    );
    scope.post('/internal/events', async (req) => {
      const raw = req.body as string;
      if (!verifySignature(opts.secret, raw, req.headers['x-ft-signature'] as string | undefined)) {
        throw new UnauthenticatedError('Invalid event signature');
      }
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new ValidationError('Event body is not valid JSON');
      }
      const event = DomainEvent.parse(json);
      const allowed = allowedSources[event.type];
      if (allowed && !allowed.includes(event.source)) {
        throw new ForbiddenError('This event source may not send this event type');
      }
      let duplicate = false;
      await opts.db.transaction(async (tx) => {
        const inserted = await tx
          .insert(processedEvents)
          .values({ eventId: event.id, type: event.type })
          .onConflictDoNothing()
          .returning({ id: processedEvents.eventId });
        if (inserted.length === 0) {
          duplicate = true;
          return;
        }
        await opts.handle(event, tx);
      });
      return { ok: true, duplicate };
    });
  });
}
