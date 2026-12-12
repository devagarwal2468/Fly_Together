import { describe, expect, it } from 'vitest';
import {
  ListNotificationsQuery,
  ListNotificationsResponse,
  MarkAllReadResponse,
  NotificationDto,
  NOTIFICATION_TYPES,
} from '../src/index';

const dto = {
  id: '6f1c0f4e-7d3a-4b8e-9a51-2a8f3c1d9e00',
  type: 'QUOTE_ADDED',
  title: 'New airline quote for BLR → DEL',
  body: 'IndiGo quoted ₹4,850 per seat.',
  link: '/groups/g1',
  groupId: 'g1',
  readAt: null,
  createdAt: '2026-12-12T10:00:00.000Z',
};

describe('NotificationDto', () => {
  it('accepts a well-formed inbox item', () => {
    expect(NotificationDto.parse(dto)).toEqual(dto);
  });
  it('rejects unknown notification types', () => {
    expect(NotificationDto.safeParse({ ...dto, type: 'PROMO' }).success).toBe(false);
  });
  it('lists every notification type', () => {
    expect(NOTIFICATION_TYPES).toEqual([
      'WELCOME',
      'GROUP_CREATED',
      'MEMBER_JOINED',
      'MEMBER_LEFT',
      'STATUS_CHANGED',
      'QUOTE_ADDED',
      'QUOTE_RESPONDED',
    ]);
  });
});

describe('ListNotificationsQuery', () => {
  it('defaults to all items, limit 20', () => {
    expect(ListNotificationsQuery.parse({})).toEqual({ unreadOnly: false, limit: 20 });
  });
  it('parses unreadOnly strictly ("false" stays false)', () => {
    expect(ListNotificationsQuery.parse({ unreadOnly: 'true' }).unreadOnly).toBe(true);
    expect(ListNotificationsQuery.parse({ unreadOnly: 'false' }).unreadOnly).toBe(false);
    expect(ListNotificationsQuery.safeParse({ unreadOnly: 'yes' }).success).toBe(false);
  });
  it('bounds limit to 1..50', () => {
    expect(ListNotificationsQuery.parse({ limit: '5' }).limit).toBe(5);
    expect(ListNotificationsQuery.safeParse({ limit: '0' }).success).toBe(false);
    expect(ListNotificationsQuery.safeParse({ limit: '51' }).success).toBe(false);
  });
  it('caps cursor length', () => {
    expect(ListNotificationsQuery.safeParse({ cursor: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('list and read-all responses', () => {
  it('validates the list envelope', () => {
    const r = { items: [dto], unreadCount: 1, nextCursor: null };
    expect(ListNotificationsResponse.parse(r)).toEqual(r);
  });
  it('validates read-all result', () => {
    expect(MarkAllReadResponse.parse({ updated: 3 })).toEqual({ updated: 3 });
    expect(MarkAllReadResponse.safeParse({ updated: -1 }).success).toBe(false);
  });
});
