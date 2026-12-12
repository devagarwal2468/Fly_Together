import { z } from 'zod';

export const NOTIFICATION_TYPES = [
  'WELCOME',
  'GROUP_CREATED',
  'MEMBER_JOINED',
  'MEMBER_LEFT',
  'STATUS_CHANGED',
  'QUOTE_ADDED',
  'QUOTE_RESPONDED',
] as const;
export const NotificationType = z.enum(NOTIFICATION_TYPES);
export type NotificationType = z.infer<typeof NotificationType>;

/** One item in a user's inbox. */
export const NotificationDto = z.object({
  id: z.string(),
  type: NotificationType,
  title: z.string(),
  body: z.string(),
  /** Web path to open, e.g. /groups/<id>. */
  link: z.string().nullable(),
  groupId: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type NotificationDto = z.infer<typeof NotificationDto>;

/** Query strings are text: accept only "true"/"false" so "false" never coerces to true. */
const BooleanFlag = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

export const ListNotificationsQuery = z.object({
  unreadOnly: BooleanFlag,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListNotificationsQuery = z.infer<typeof ListNotificationsQuery>;

export const ListNotificationsResponse = z.object({
  items: z.array(NotificationDto),
  unreadCount: z.number().int().min(0),
  nextCursor: z.string().nullable(),
});
export type ListNotificationsResponse = z.infer<typeof ListNotificationsResponse>;

export const MarkAllReadResponse = z.object({ updated: z.number().int().min(0) });
export type MarkAllReadResponse = z.infer<typeof MarkAllReadResponse>;
