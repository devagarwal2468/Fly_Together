import type { FastifyInstance } from 'fastify';
import { DomainEvent } from '@ft/contracts';
import type { Database } from './db';
import { processedEvents } from './outbox';
import { verifySignature } from './signing';
import { UnauthenticatedError, ValidationError } from './errors';

export type EventHandler = (
  event: DomainEvent,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
) => Promise<void>;

/**
 * Registers POST /internal/events. Verifies the HMAC signature, validates the envelope,
 * and runs the handler exactly once per event id (dedupe row written in the same transaction).
 */
export function registerEventConsumer(
  app: FastifyInstance,
  opts: { db: Database; secret: string; handle: EventHandler },
): void {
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
