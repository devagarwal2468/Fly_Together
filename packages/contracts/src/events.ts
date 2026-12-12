import { z } from 'zod';

const base = z.object({
  groupId: z.string(),
  route: z.string(),
  recipientUserIds: z.array(z.string()),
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
 * listed (403). Each producer also signs with its own key and consumers verify with the key of
 * the claimed source (security review F9), so the source itself is authenticated.
 */
export const DEFAULT_EVENT_SOURCES: Readonly<Record<EventType, readonly string[]>> = {
  'user.registered': ['identity'],
  'user.erased': ['identity'],
  'group.created': ['groups'],
  'group.member_joined': ['groups'],
  'group.member_left': ['groups'],
  'group.status_changed': ['groups'],
  'group.quote_added': ['groups'],
  'group.quote_responded': ['groups'],
};
