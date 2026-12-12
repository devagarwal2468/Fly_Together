import type { DomainEvent, EventOf, NotificationType } from '@ft/contracts';
import { STATUS_LABELS, formatINR, type GroupStatus } from '@ft/domain';

/** An inbox item for one recipient, before it is stored or sent. */
export interface InboxItem {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  groupId: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/**
 * "20 Dec 2026, 18:00 IST". Formatted by hand (IST has no DST) so output does not depend on
 * the ICU build of the runtime.
 */
export function formatIstDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const d = new Date(ms + IST_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} IST`;
}

/** "2027-01-05" → "5 Jan 2027" (a calendar day, no timezone conversion). */
export function formatTravelDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) return date;
  return `${Number(m[3])} ${month} ${m[1]}`;
}

const seatsText = (n: number) => `${n} ${n === 1 ? 'seat' : 'seats'}`;
const groupLink = (groupId: string) => `/groups/${groupId}`;
const unique = (ids: readonly string[]) => [...new Set(ids)];

const STATUS_COPY: Record<GroupStatus, string> = {
  GATHERING:
    'The group is below its minimum size, so it is gathering travellers again. Your seats are still held.',
  MIN_REACHED:
    'The group has reached its minimum size. The operator will now request group quotes from airlines. No fare is fixed yet; we will tell you when a quote arrives.',
  REQUESTING_QUOTES:
    'The operator is requesting group fares from airlines. We will notify you when a quote arrives.',
  QUOTE_RECEIVED:
    'An airline quote has been received for this group. Open the group page to see the fare and its validity.',
  PASSENGER_CONFIRMATION:
    'Members are now asked to confirm or decline the current quote before it expires. Open the group page to respond.',
  BOOKING_CONFIRMED:
    'The operator has marked the group booking as confirmed. Open the group page for your booking details.',
  CANCELLED: 'This group has been cancelled. No booking will be made for it.',
};

function isKnownStatus(s: string): s is GroupStatus {
  return Object.hasOwn(STATUS_LABELS, s);
}

function statusChanged(e: EventOf<'group.status_changed'>): InboxItem[] {
  const p = e.payload;
  const to = p.to;
  const known = isKnownStatus(to);
  const title = known ? `${p.route}: ${STATUS_LABELS[to]}` : `${p.route}: status updated`;
  let body = known ? STATUS_COPY[to] : `The group status changed to ${to}.`;
  if (p.note) body += ` Operator note: ${p.note}`;
  return unique(p.recipientUserIds).map((userId) => ({
    userId,
    type: 'STATUS_CHANGED',
    title,
    body,
    link: groupLink(p.groupId),
    groupId: p.groupId,
  }));
}

/**
 * Pure mapping from a domain event to the inbox items it produces, one per recipient.
 * Copy is plain and factual: fares are quotes until confirmed, and no money moves in the MVP.
 */
export function notificationsFor(event: DomainEvent): InboxItem[] {
  switch (event.type) {
    case 'user.erased':
      // Handled by NotificationService (deletes the inbox); produces no new items.
      return [];
    case 'user.consent_withdrawn':
    case 'user.consent_granted':
      // Consumed by groups (airline data sharing); nobody is notified.
      return [];
    case 'user.registered': {
      const p = event.payload;
      return [
        {
          userId: p.userId,
          type: 'WELCOME',
          title: `Welcome to FlyTogether India, ${p.name}`,
          body: 'Your account is ready. Search for a group on your route and date, or start one. Fares shown before an airline quote arrives are estimates.',
          link: '/groups',
          groupId: null,
        },
      ];
    }
    case 'group.created': {
      const p = event.payload;
      return [
        {
          userId: p.createdBy,
          type: 'GROUP_CREATED',
          title: `Your group ${p.route} is live`,
          body: `Other travellers flying ${p.route} on ${formatTravelDate(p.travelDate)} can now find and join it. We will update you as the group fills.`,
          link: groupLink(p.groupId),
          groupId: p.groupId,
        },
      ];
    }
    case 'group.member_joined': {
      const p = event.payload;
      return [
        {
          userId: p.userId,
          type: 'MEMBER_JOINED',
          title: `You joined the ${p.route} group`,
          body: `You hold ${seatsText(p.seats)} in this group. ${p.seatsTaken} of ${p.targetSize} seats filled. Nothing is charged at this stage.`,
          link: groupLink(p.groupId),
          groupId: p.groupId,
        },
      ];
    }
    case 'group.member_left': {
      const p = event.payload;
      return [
        {
          userId: p.userId,
          type: 'MEMBER_LEFT',
          title: `You left the ${p.route} group`,
          body: `Your ${seatsText(p.seats)} were released. ${p.seatsTaken} of ${p.targetSize} seats are now filled.`,
          link: groupLink(p.groupId),
          groupId: p.groupId,
        },
      ];
    }
    case 'group.status_changed':
      return statusChanged(event);
    case 'group.quote_added': {
      const p = event.payload;
      const body =
        `${p.airline} has quoted ${formatINR(p.farePerSeat)} per seat for this group. ` +
        `This is a quote, not a confirmed booking. Please respond before ${formatIstDateTime(p.validUntil)}.`;
      return unique(p.recipientUserIds).map((userId) => ({
        userId,
        type: 'QUOTE_ADDED',
        title: `New airline quote for ${p.route}`,
        body,
        link: groupLink(p.groupId),
        groupId: p.groupId,
      }));
    }
    case 'group.quote_responded': {
      const p = event.payload;
      const confirmed = p.decision === 'CONFIRM';
      return [
        {
          userId: p.userId,
          type: 'QUOTE_RESPONDED',
          title: confirmed
            ? `You accepted the quote for ${p.route}`
            : `You declined the quote for ${p.route}`,
          body: confirmed
            ? 'We have recorded your confirmation. This is a booking commitment only; no payment has been taken. The operator will update the group once members have responded.'
            : 'We have recorded that you declined this quote. We will notify you if a new quote arrives.',
          link: groupLink(p.groupId),
          groupId: p.groupId,
        },
      ];
    }
  }
}
