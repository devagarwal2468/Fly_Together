import { index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { processedEvents } from '@ft/platform';

export { processedEvents };

/**
 * One inbox item per (event, recipient). The unique key makes event fan-out idempotent.
 * Text columns (not varchar(n)) so a long but valid event field can never poison delivery.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id').notNull(),
    type: varchar('type', { length: 40 }).notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    link: text('link'),
    groupId: text('group_id'),
    eventId: uuid('event_id').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notifications_user_created_idx').on(t.userId, t.createdAt.desc()),
    uniqueIndex('notifications_event_user_uq').on(t.eventId, t.userId),
  ],
);

export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotificationRow = typeof notifications.$inferInsert;
