import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { DomainEvent } from '@ft/contracts';
import { NotFoundError } from '@ft/platform';
import type { NotificationChannel, OutgoingNotification } from '../../src/channels';
import type {
  ListOptions,
  NotificationsRepository,
} from '../../src/repositories/notifications-repository';
import type { NewNotificationRow, NotificationRow } from '../../src/db/schema';
import { NotificationService } from '../../src/services/notification-service';

/** In-memory repository with the same semantics as the drizzle one. */
class MemoryRepo implements NotificationsRepository {
  rows: NotificationRow[] = [];
  async deleteAllForUser(_exec: unknown, userId: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => r.userId !== userId);
    return before - this.rows.length;
  }
  async insert(_exec: unknown, n: NewNotificationRow) {
    if (this.rows.some((r) => r.eventId === n.eventId && r.userId === n.userId)) return false;
    this.rows.push({
      id: randomUUID(),
      readAt: null,
      createdAt: new Date(),
      link: null,
      groupId: null,
      ...n,
    } as NotificationRow);
    return true;
  }
  async listForUser(userId: string, o: ListOptions) {
    return this.rows
      .filter((r) => r.userId === userId && (!o.unreadOnly || r.readAt === null))
      .filter(
        (r) =>
          !o.after ||
          r.createdAt < o.after.createdAt ||
          (r.createdAt.getTime() === o.after.createdAt.getTime() && r.id < o.after.id),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .slice(0, o.limit);
  }
  async countUnread(userId: string) {
    return this.rows.filter((r) => r.userId === userId && r.readAt === null).length;
  }
  async markRead(userId: string, id: string, at: Date) {
    const r = this.rows.find((x) => x.id === id && x.userId === userId);
    if (!r) return undefined;
    r.readAt ??= at;
    return r;
  }
  async markAllRead(userId: string, at: Date) {
    const unread = this.rows.filter((r) => r.userId === userId && r.readAt === null);
    for (const r of unread) r.readAt = at;
    return unread.length;
  }
}

class RecordingChannel implements NotificationChannel {
  sent: OutgoingNotification[] = [];
  constructor(readonly name: string) {}
  async deliver(n: OutgoingNotification) {
    this.sent.push(n);
  }
}

const NOW = new Date('2026-12-12T10:00:00.000Z');
const quoteEvent: DomainEvent = {
  id: randomUUID(),
  type: 'group.quote_added',
  occurredAt: NOW.toISOString(),
  source: 'groups',
  payload: {
    groupId: 'g1',
    route: 'BLR → DEL',
    recipientUserIds: ['u1', 'u2', 'u3'],
    quoteId: 'q1',
    airline: 'IndiGo',
    farePerSeat: 485_000,
    validUntil: '2026-12-20T12:30:00.000Z',
  },
};

function setup() {
  const repo = new MemoryRepo();
  const a = new RecordingChannel('in-app');
  const b = new RecordingChannel('email-log');
  const svc = new NotificationService({ repo, channels: [a, b], clock: () => NOW });
  return { repo, a, b, svc };
}

describe('NotificationService.handleEvent', () => {
  it('delivers each recipient item to every channel, stamped with event id and clock', async () => {
    const { a, b, svc } = setup();
    await svc.handleEvent(quoteEvent, {} as never);
    expect(a.sent.map((n) => n.userId)).toEqual(['u1', 'u2', 'u3']);
    expect(b.sent.map((n) => n.userId)).toEqual(['u1', 'u2', 'u3']);
    expect(a.sent.every((n) => n.eventId === quoteEvent.id && n.createdAt === NOW)).toBe(true);
  });

  it('a failing channel fails the whole event so the producer retries', async () => {
    const { repo } = setup();
    const boom: NotificationChannel = {
      name: 'boom',
      deliver: async () => {
        throw new Error('provider down');
      },
    };
    const svc = new NotificationService({ repo, channels: [boom], clock: () => NOW });
    await expect(svc.handleEvent(quoteEvent, {} as never)).rejects.toThrow('provider down');
  });
});

describe('NotificationService inbox', () => {
  async function seeded() {
    const s = setup();
    for (let i = 0; i < 5; i++) {
      await s.repo.insert(undefined, {
        userId: 'alice',
        type: 'WELCOME',
        title: `t${i}`,
        body: 'b',
        eventId: randomUUID(),
        createdAt: new Date(NOW.getTime() + i * 1000),
      });
    }
    await s.repo.insert(undefined, {
      userId: 'bob',
      type: 'WELCOME',
      title: 'bob',
      body: 'b',
      eventId: randomUUID(),
      createdAt: NOW,
    });
    return s;
  }

  it('lists newest first with a cursor that pages without overlap', async () => {
    const { svc } = await seeded();
    const p1 = await svc.list('alice', { unreadOnly: false, limit: 2 });
    expect(p1.items.map((i) => i.title)).toEqual(['t4', 't3']);
    expect(p1.unreadCount).toBe(5);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = await svc.list('alice', { unreadOnly: false, limit: 2, cursor: p1.nextCursor! });
    expect(p2.items.map((i) => i.title)).toEqual(['t2', 't1']);
    const p3 = await svc.list('alice', { unreadOnly: false, limit: 2, cursor: p2.nextCursor! });
    expect(p3.items.map((i) => i.title)).toEqual(['t0']);
    expect(p3.nextCursor).toBeNull();
  });

  it('maps rows to DTOs with ISO timestamps', async () => {
    const { svc } = await seeded();
    const { items } = await svc.list('bob', { unreadOnly: false, limit: 20 });
    expect(items[0]).toEqual({
      id: expect.any(String),
      type: 'WELCOME',
      title: 'bob',
      body: 'b',
      link: null,
      groupId: null,
      readAt: null,
      createdAt: NOW.toISOString(),
    });
  });

  it('marks only the owner’s item read; someone else’s id is NotFound', async () => {
    const { svc, repo } = await seeded();
    const bobs = repo.rows.find((r) => r.userId === 'bob')!;
    await expect(svc.markRead('alice', bobs.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(bobs.readAt).toBeNull();
    const dto = await svc.markRead('bob', bobs.id);
    expect(dto.readAt).toBe(NOW.toISOString());
  });

  it('read-all touches only the caller’s unread items', async () => {
    const { svc } = await seeded();
    expect(await svc.markAllRead('alice')).toEqual({ updated: 5 });
    expect(await svc.markAllRead('alice')).toEqual({ updated: 0 });
    expect((await svc.list('bob', { unreadOnly: true, limit: 20 })).unreadCount).toBe(1);
  });
});
