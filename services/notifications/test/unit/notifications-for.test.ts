import { describe, expect, it } from 'vitest';
import type { DomainEvent, EventType, PayloadOf } from '@ft/contracts';
import { STATUS_LABELS } from '@ft/domain';
import {
  formatIstDateTime,
  formatTravelDate,
  notificationsFor,
} from '../../src/services/notifications-for';

const GROUP = '0b9a8c1e-1111-4222-8333-444455556666';
const ROUTE = 'BLR → DEL';

function event<T extends EventType>(type: T, payload: PayloadOf<T>): DomainEvent {
  return {
    id: '7e0f6a52-90c1-4d3e-8f7a-0c3b2a1d4e5f',
    type,
    occurredAt: '2026-12-12T10:00:00.000Z',
    source: 'groups',
    payload,
  } as DomainEvent;
}

const groupBase = { groupId: GROUP, route: ROUTE, recipientUserIds: ['u1', 'u2', 'u3'] };

describe('formatting helpers', () => {
  it('formats an ISO instant in IST (UTC+05:30) with a 24h clock', () => {
    expect(formatIstDateTime('2026-12-20T12:30:00.000Z')).toBe('20 Dec 2026, 18:00 IST');
    // crosses midnight into the next IST day
    expect(formatIstDateTime('2026-12-31T19:00:00Z')).toBe('1 Jan 2027, 00:30 IST');
  });
  it('formats a calendar travel date without timezone shifts', () => {
    expect(formatTravelDate('2027-01-05')).toBe('5 Jan 2027');
  });
  it('falls back to the raw value for unparseable input', () => {
    expect(formatIstDateTime('soon')).toBe('soon');
    expect(formatTravelDate('someday')).toBe('someday');
  });
});

describe('notificationsFor', () => {
  it('creates no inbox items for consent changes (F8d: groups consumes them)', () => {
    for (const type of ['user.consent_withdrawn', 'user.consent_granted'] as const) {
      const p = { userId: 'u1', purpose: 'group-booking-data-sharing' as const, version: 2 };
      expect(notificationsFor(event(type, p))).toEqual([]);
    }
  });

  it('user.registered → one welcome item for the new user', () => {
    const items = notificationsFor(
      event('user.registered', { userId: 'u9', name: 'Asha', recipientUserIds: ['u9'] }),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      userId: 'u9',
      type: 'WELCOME',
      groupId: null,
      link: '/groups',
    });
    expect(items[0]!.title).toBe('Welcome to FlyTogether India, Asha');
    expect(items[0]!.body).toMatch(/estimate/i);
  });

  it('group.created → only the creator, "Your group BLR → DEL is live"', () => {
    const items = notificationsFor(
      event('group.created', { ...groupBase, createdBy: 'u1', travelDate: '2027-01-05' }),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      userId: 'u1',
      type: 'GROUP_CREATED',
      title: 'Your group BLR → DEL is live',
      link: `/groups/${GROUP}`,
      groupId: GROUP,
    });
    expect(items[0]!.body).toContain('5 Jan 2027');
  });

  it('group.member_joined → only the joining user, with seat progress', () => {
    const items = notificationsFor(
      event('group.member_joined', {
        ...groupBase,
        userId: 'u2',
        seats: 2,
        seatsTaken: 7,
        targetSize: 20,
      }),
    );
    expect(items.map((i) => i.userId)).toEqual(['u2']);
    expect(items[0]!.type).toBe('MEMBER_JOINED');
    expect(items[0]!.title).toBe('You joined the BLR → DEL group');
    expect(items[0]!.body).toContain('7 of 20 seats filled');
    expect(items[0]!.body).toContain('2 seats');
    expect(items[0]!.link).toBe(`/groups/${GROUP}`);
  });

  it('uses singular "seat" for one seat', () => {
    const [item] = notificationsFor(
      event('group.member_joined', {
        ...groupBase,
        userId: 'u2',
        seats: 1,
        seatsTaken: 1,
        targetSize: 20,
      }),
    );
    expect(item!.body).toContain('1 seat ');
    expect(item!.body).toContain('1 of 20 seats filled');
  });

  it('group.member_left → only the leaving user', () => {
    const items = notificationsFor(
      event('group.member_left', {
        ...groupBase,
        userId: 'u3',
        seats: 1,
        seatsTaken: 6,
        targetSize: 20,
      }),
    );
    expect(items.map((i) => i.userId)).toEqual(['u3']);
    expect(items[0]!.type).toBe('MEMBER_LEFT');
    expect(items[0]!.title).toBe('You left the BLR → DEL group');
    expect(items[0]!.body).toContain('6 of 20 seats');
  });

  describe('group.status_changed', () => {
    const changed = (to: string, note: string | null = null, from = 'GATHERING') =>
      notificationsFor(event('group.status_changed', { ...groupBase, from, to, note }));

    it('fans out to every recipient, once each', () => {
      const items = notificationsFor(
        event('group.status_changed', {
          ...groupBase,
          recipientUserIds: ['u1', 'u2', 'u1', 'u3'],
          from: 'GATHERING',
          to: 'MIN_REACHED',
          note: null,
        }),
      );
      expect(items.map((i) => i.userId)).toEqual(['u1', 'u2', 'u3']);
      expect(new Set(items.map((i) => i.type))).toEqual(new Set(['STATUS_CHANGED']));
    });

    it('uses the shared stage label in the title', () => {
      const [item] = changed('REQUESTING_QUOTES', null, 'MIN_REACHED');
      expect(item!.title).toBe(`BLR → DEL: ${STATUS_LABELS.REQUESTING_QUOTES}`);
    });

    it('MIN_REACHED explains the operator will now request airline quotes', () => {
      const [item] = changed('MIN_REACHED');
      expect(item!.body).toMatch(/operator will now request group quotes from airlines/i);
      expect(item!.body).toMatch(/no fare is fixed yet/i);
    });

    it('BOOKING_CONFIRMED has its own copy', () => {
      const [item] = changed('BOOKING_CONFIRMED', null, 'PASSENGER_CONFIRMATION');
      expect(item!.title).toBe(`BLR → DEL: ${STATUS_LABELS.BOOKING_CONFIRMED}`);
      expect(item!.body).toMatch(/marked the group booking as confirmed/i);
    });

    it('CANCELLED says no booking will be made and includes the operator note', () => {
      const [item] = changed('CANCELLED', 'Not enough travellers before the deadline');
      expect(item!.body).toMatch(/cancelled/i);
      expect(item!.body).toMatch(/no booking will be made/i);
      expect(item!.body).toContain('Operator note: Not enough travellers before the deadline');
    });

    it('has distinct copy for every known status', () => {
      const statuses = Object.keys(STATUS_LABELS);
      const bodies = statuses.map((s) => changed(s)[0]!.body);
      expect(new Set(bodies).size).toBe(statuses.length);
    });

    it('degrades gracefully for a status it does not know', () => {
      const [item] = changed('ON_HOLD');
      expect(item!.title).toBe('BLR → DEL: status updated');
      expect(item!.body).toContain('ON_HOLD');
    });
  });

  it('group.quote_added → every recipient, fare in INR, IST deadline, "not a confirmed booking"', () => {
    const items = notificationsFor(
      event('group.quote_added', {
        ...groupBase,
        quoteId: 'q1',
        airline: 'IndiGo',
        farePerSeat: 485_000,
        validUntil: '2026-12-20T12:30:00.000Z',
      }),
    );
    expect(items.map((i) => i.userId)).toEqual(['u1', 'u2', 'u3']);
    const item = items[0]!;
    expect(item.type).toBe('QUOTE_ADDED');
    expect(item.title).toBe('New airline quote for BLR → DEL');
    expect(item.body).toContain('IndiGo');
    expect(item.body).toContain('₹4,850 per seat');
    expect(item.body).toContain('respond before 20 Dec 2026, 18:00 IST');
    expect(item.body).toMatch(/this is a quote, not a confirmed booking/i);
  });

  it('group.quote_responded → only the responding user, per decision', () => {
    const confirm = notificationsFor(
      event('group.quote_responded', {
        ...groupBase,
        quoteId: 'q1',
        userId: 'u2',
        decision: 'CONFIRM',
      }),
    );
    expect(confirm.map((i) => i.userId)).toEqual(['u2']);
    expect(confirm[0]!.type).toBe('QUOTE_RESPONDED');
    expect(confirm[0]!.title).toBe('You accepted the quote for BLR → DEL');
    expect(confirm[0]!.body).toMatch(/no payment has been taken/i);

    const reject = notificationsFor(
      event('group.quote_responded', {
        ...groupBase,
        quoteId: 'q1',
        userId: 'u3',
        decision: 'REJECT',
      }),
    );
    expect(reject.map((i) => i.userId)).toEqual(['u3']);
    expect(reject[0]!.title).toBe('You declined the quote for BLR → DEL');
  });

  it('never produces hype words in any copy', () => {
    const all = [
      ...notificationsFor(
        event('user.registered', { userId: 'u', name: 'A', recipientUserIds: [] }),
      ),
      ...notificationsFor(
        event('group.quote_added', {
          ...groupBase,
          quoteId: 'q',
          airline: 'X',
          farePerSeat: 100,
          validUntil: '2026-12-20T00:00:00Z',
        }),
      ),
    ];
    for (const i of all) expect(`${i.title} ${i.body}`).not.toMatch(/guarantee|best price|!/i);
  });

  it('group events with no recipients produce nothing', () => {
    expect(
      notificationsFor(
        event('group.quote_added', {
          ...groupBase,
          recipientUserIds: [],
          quoteId: 'q',
          airline: 'X',
          farePerSeat: 100,
          validUntil: '2026-12-20T00:00:00Z',
        }),
      ),
    ).toEqual([]);
  });
});
