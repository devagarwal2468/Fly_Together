import type { FastifyInstance } from 'fastify';
import { DEFAULT_EVENT_SOURCES, DomainEvent, type EventType } from '@ft/contracts';
import type { Database } from './db';
import type { EventVerifyKeys } from './event-keys';
import { processedEvents } from './outbox';
import { verifySignature } from './signing';
import { ForbiddenError, UnauthenticatedError, ValidationError } from './errors';

export type EventHandler = (
  event: DomainEvent,
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
) => Promise<void>;

/** Allowed producers per event type. A type without an entry accepts any source. */
export type AllowedEventSources = Partial<Record<EventType, readonly string[]>>;

/** Producers whose public key verifies the signature over the raw body (normally exactly one). */
function signersOf(keys: EventVerifyKeys, raw: string, header: string | undefined): string[] {
  return Object.entries(keys)
    .filter(([, list]) => list.some((key) => verifySignature(key, raw, header)))
    .map(([source]) => source);
}

/**
 * Registers POST /internal/events (security review F9):
 * 1. Authenticates the signer: some producer's Ed25519 public key must verify the signature over
 *    the raw body (401).
 * 2. Validates the envelope (400).
 * 3. The declared `source` must be a producer whose key verified the signature (401), so one
 *    producer's key cannot vouch for another producer's events.
 * 4. That source must be allowed to produce the event type (403).
 * Nothing is recorded for a refused event. The handler runs exactly once per event id (dedupe
 * row written in the same transaction).
 *
 * `verifyKeys` holds only the public keys of the producers this service consumes from (least
 * privilege). Holding them does not let this service sign: it cannot forge events for others.
 *
 * `allowedSources` defaults to DEFAULT_EVENT_SOURCES (user.* from identity, group.* from groups).
 * A map passed in replaces the defaults entirely.
 */
export function registerEventConsumer(
  app: FastifyInstance,
  opts: {
    db: Database;
    verifyKeys: EventVerifyKeys;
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
      const signers = signersOf(
        opts.verifyKeys,
        raw,
        req.headers['x-ft-signature'] as string | undefined,
      );
      if (signers.length === 0) throw new UnauthenticatedError('Invalid event signature');
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        throw new ValidationError('Event body is not valid JSON');
      }
      const event = DomainEvent.parse(json);
      if (!signers.includes(event.source)) {
        throw new UnauthenticatedError('The event signature does not belong to its source');
      }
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
