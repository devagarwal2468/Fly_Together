import { z } from 'zod';
import { ConsentPurpose } from './auth';

const base = z.object({
  groupId: z.string(),
  route: z.string(),
  recipientUserIds: z.array(z.string()),
});

/**
 * A consent was withdrawn or given again (DPDP, security review F8d). `version` counts the
 * consent's state changes for this user and purpose (registration = 1, then +1 per withdrawal or
 * grant), so consumers apply an event only when its version is higher than the one they hold:
 * correct under at-least-once and out-of-order delivery. No recipients: nobody is notified.
 */
const consentChanged = z.object({
  userId: z.string(),
  purpose: ConsentPurpose,
  version: z.number().int().min(1),
});

export const EventPayloads = {
  'user.registered': z.object({
    userId: z.string(),
    name: z.string(),
    recipientUserIds: z.array(z.string()),
  }),
  'user.erased': z.object({
    userId: z.string(),
    recipientUserIds: z.array(z.string()),
  }),
  'user.consent_withdrawn': consentChanged,
  'user.consent_granted': consentChanged,
  'group.created': base.extend({ createdBy: z.string(), travelDate: z.string() }),
  'group.member_joined': base.extend({
    userId: z.string(),
    seats: z.number(),
    seatsTaken: z.number(),
    targetSize: z.number(),
  }),
  'group.member_left': base.extend({
    userId: z.string(),
    seats: z.number(),
    seatsTaken: z.number(),
    targetSize: z.number(),
  }),
  'group.status_changed': base.extend({
    from: z.string(),
    to: z.string(),
    note: z.string().nullable(),
  }),
  'group.quote_added': base.extend({
    quoteId: z.string(),
    airline: z.string(),
    farePerSeat: z.number(),
    validUntil: z.string(),
  }),
  'group.quote_responded': base.extend({
    quoteId: z.string(),
    userId: z.string(),
    decision: z.enum(['CONFIRM', 'REJECT']),
  }),
} as const;

export type EventType = keyof typeof EventPayloads;
export const EVENT_TYPES = Object.keys(EventPayloads) as EventType[];

const envelope = <T extends EventType>(type: T) =>
  z.object({
    id: z.uuid(),
    type: z.literal(type),
    occurredAt: z.iso.datetime(),
    source: z.string().min(1).max(40),
    payload: EventPayloads[type],
  });

export const DomainEvent = z.discriminatedUnion('type', [
  envelope('user.registered'),
  envelope('user.erased'),
  envelope('user.consent_withdrawn'),
  envelope('user.consent_granted'),
  envelope('group.created'),
  envelope('group.member_joined'),
  envelope('group.member_left'),
  envelope('group.status_changed'),
  envelope('group.quote_added'),
  envelope('group.quote_responded'),
]);
export type DomainEvent = z.infer<typeof DomainEvent>;
export type EventOf<T extends EventType> = Extract<DomainEvent, { type: T }>;
export type PayloadOf<T extends EventType> = z.infer<(typeof EventPayloads)[T]>;

/**
 * Which `source` may produce each event type. Consumers refuse an event whose source is not
 * listed (403). Each producer also signs with its own Ed25519 private key and consumers verify
 * with the public key of the claimed source (security review F9), so the source itself is
 * authenticated.
 */
export const DEFAULT_EVENT_SOURCES: Readonly<Record<EventType, readonly string[]>> = {
  'user.registered': ['identity'],
  'user.erased': ['identity'],
  'user.consent_withdrawn': ['identity'],
  'user.consent_granted': ['identity'],
  'group.created': ['groups'],
  'group.member_joined': ['groups'],
  'group.member_left': ['groups'],
  'group.status_changed': ['groups'],
  'group.quote_added': ['groups'],
  'group.quote_responded': ['groups'],
};
