import type { NotificationsRepository } from '../repositories/notifications-repository';
import type { DeliveryContext, NotificationChannel, OutgoingNotification } from './channel';

/** Stores the item in the user's inbox. Duplicate (event, user) pairs are ignored. */
export class InAppChannel implements NotificationChannel {
  readonly name = 'in-app';
  constructor(private readonly repo: NotificationsRepository) {}

  async deliver(n: OutgoingNotification, ctx: DeliveryContext): Promise<void> {
    await this.repo.insert(ctx.exec, {
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      groupId: n.groupId,
      eventId: n.eventId,
      createdAt: n.createdAt,
    });
  }
}
