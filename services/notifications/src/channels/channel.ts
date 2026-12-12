import type { Executor } from '@ft/platform';
import type { InboxItem } from '../services/notifications-for';

/** An inbox item ready to deliver: tied to the event that caused it. */
export interface OutgoingNotification extends InboxItem {
  eventId: string;
  createdAt: Date;
}

export interface DeliveryContext {
  /** The event-handling transaction; DB-backed channels must write through it. */
  exec: Executor;
}

export interface NotificationChannel {
  readonly name: string;
  deliver(n: OutgoingNotification, ctx: DeliveryContext): Promise<void>;
}
