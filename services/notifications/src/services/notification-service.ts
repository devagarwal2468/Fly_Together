import type {
  DomainEvent,
  ListNotificationsResponse,
  MarkAllReadResponse,
  NotificationDto,
  NotificationType,
} from '@ft/contracts';
import { NotFoundError, type Executor } from '@ft/platform';
import type { NotificationChannel } from '../channels';
import type { NotificationRow } from '../db/schema';
import type { NotificationsRepository } from '../repositories/notifications-repository';
import { decodeCursor, encodeCursor } from './cursor';
import { notificationsFor } from './notifications-for';

export function toDto(r: NotificationRow): NotificationDto {
  return {
    id: r.id,
    type: r.type as NotificationType,
    title: r.title,
    body: r.body,
    link: r.link,
    groupId: r.groupId,
    readAt: r.readAt ? r.readAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  };
}

export class NotificationService {
  private readonly clock: () => Date;

  constructor(
    private readonly deps: {
      repo: NotificationsRepository;
      channels: readonly NotificationChannel[];
      clock?: () => Date;
    },
  ) {
    this.clock = deps.clock ?? (() => new Date());
  }

  /**
   * Fans an event out to every recipient on every channel, inside the consumer's transaction.
   * Any failure rolls back the dedupe row too, so the producer's relay retries the event.
   */
  async handleEvent(event: DomainEvent, exec: Executor): Promise<void> {
    // Set from the clock (ms precision) rather than the DB default (µs), so keyset cursors
    // built from JS Dates compare exactly; all items of one event share the timestamp.
    if (event.type === 'user.erased') {
      // DPDP right to erasure: the inbox may contain the user's name, so remove it entirely.
      await this.deps.repo.deleteAllForUser(exec, event.payload.userId);
      return;
    }
    const createdAt = this.clock();
    for (const item of notificationsFor(event)) {
      const n = { ...item, eventId: event.id, createdAt };
      for (const channel of this.deps.channels) await channel.deliver(n, { exec });
    }
  }

  async list(
    userId: string,
    q: { unreadOnly: boolean; limit: number; cursor?: string },
  ): Promise<ListNotificationsResponse> {
    const after = q.cursor ? decodeCursor(q.cursor) : undefined;
    const [rows, unreadCount] = await Promise.all([
      this.deps.repo.listForUser(userId, {
        unreadOnly: q.unreadOnly,
        limit: q.limit + 1,
        ...(after ? { after } : {}),
      }),
      this.deps.repo.countUnread(userId),
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: page.map(toDto),
      unreadCount,
      nextCursor:
        rows.length > q.limit && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /** BOLA: the lookup is scoped to the caller, so another user's id is indistinguishable from a missing one. */
  async markRead(userId: string, id: string): Promise<NotificationDto> {
    const row = await this.deps.repo.markRead(userId, id, this.clock());
    if (!row) throw new NotFoundError('Notification not found');
    return toDto(row);
  }

  async markAllRead(userId: string): Promise<MarkAllReadResponse> {
    return { updated: await this.deps.repo.markAllRead(userId, this.clock()) };
  }
}
