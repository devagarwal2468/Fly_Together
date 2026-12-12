import type { Logger } from '@ft/platform';
import type { DeliveryContext, NotificationChannel, OutgoingNotification } from './channel';

/**
 * PLACEHOLDERS for real providers (e.g. an email API / DLT-registered SMS gateway).
 * They only log that a message would have been sent. The log line carries ids and the
 * notification type, never an email address, phone number or message body.
 *
 * When a real provider is added it should not be called inside the event transaction:
 * write a delivery job in the same transaction and send it from a worker (like the outbox).
 */
abstract class LogOnlyChannel implements NotificationChannel {
  abstract readonly name: string;
  protected abstract readonly medium: 'email' | 'sms';
  constructor(private readonly logger: Logger) {}

  async deliver(n: OutgoingNotification, _ctx?: DeliveryContext): Promise<void> {
    this.logger.info(
      {
        channel: this.medium,
        userId: n.userId,
        notificationType: n.type,
        eventId: n.eventId,
        groupId: n.groupId,
      },
      `${this.medium} delivery skipped: log-only placeholder channel`,
    );
  }
}

export class LogEmailChannel extends LogOnlyChannel {
  readonly name = 'email-log';
  protected readonly medium = 'email';
}

export class LogSmsChannel extends LogOnlyChannel {
  readonly name = 'sms-log';
  protected readonly medium = 'sms';
}
