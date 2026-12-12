import { and, count, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database, Executor } from '@ft/platform';
import { notifications, type NewNotificationRow, type NotificationRow } from '../db/schema';
import type { CursorPosition } from '../services/cursor';

export interface ListOptions {
  unreadOnly: boolean;
  limit: number;
  /** Return items strictly older than this position (keyset pagination). */
  after?: CursorPosition;
}

export interface NotificationsRepository {
  /** Inserts unless (eventId, userId) already exists; returns whether a row was written. */
  insert(exec: Executor, n: NewNotificationRow): Promise<boolean>;
  listForUser(userId: string, opts: ListOptions): Promise<NotificationRow[]>;
  countUnread(userId: string): Promise<number>;
  /** Marks the user's own item read (keeps the first read time). Undefined when not theirs. */
  markRead(userId: string, id: string, at: Date): Promise<NotificationRow | undefined>;
  markAllRead(userId: string, at: Date): Promise<number>;
  /** Erasure: removes every inbox item of the user. Returns the number deleted. */
  deleteAllForUser(exec: Executor, userId: string): Promise<number>;
}

export class DrizzleNotificationsRepository implements NotificationsRepository {
  constructor(private readonly db: Database) {}

  async deleteAllForUser(exec: Executor, userId: string): Promise<number> {
    const rows = await exec
      .delete(notifications)
      .where(eq(notifications.userId, userId))
      .returning({ id: notifications.id });
    return rows.length;
  }

  async insert(exec: Executor, n: NewNotificationRow): Promise<boolean> {
    const rows = await exec
      .insert(notifications)
      .values(n)
      .onConflictDoNothing({ target: [notifications.eventId, notifications.userId] })
      .returning({ id: notifications.id });
    return rows.length > 0;
  }

  async listForUser(userId: string, o: ListOptions): Promise<NotificationRow[]> {
    const conditions = [eq(notifications.userId, userId)];
    if (o.unreadOnly) conditions.push(isNull(notifications.readAt));
    if (o.after) {
      conditions.push(
        or(
          lt(notifications.createdAt, o.after.createdAt),
          and(eq(notifications.createdAt, o.after.createdAt), lt(notifications.id, o.after.id)),
        )!,
      );
    }
    return this.db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(o.limit);
  }

  async countUnread(userId: string): Promise<number> {
    const [r] = await this.db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return Number(r?.n ?? 0);
  }

  async markRead(userId: string, id: string, at: Date): Promise<NotificationRow | undefined> {
    const [row] = await this.db
      .update(notifications)
      .set({ readAt: sql`coalesce(${notifications.readAt}, ${at.toISOString()}::timestamptz)` })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .returning();
    return row;
  }

  async markAllRead(userId: string, at: Date): Promise<number> {
    const rows = await this.db
      .update(notifications)
      .set({ readAt: at })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return rows.length;
  }
}
