import type { Logger } from '@ft/platform';
import type { NotificationsRepository } from '../repositories/notifications-repository';
import type { NotificationChannel } from './channel';
import { InAppChannel } from './in-app';
import { LogEmailChannel, LogSmsChannel } from './log-channels';

export * from './channel';
export { InAppChannel } from './in-app';
export { LogEmailChannel, LogSmsChannel } from './log-channels';

/** In-app is always on; the log-only placeholders are enabled by config flags. */
export function buildChannels(opts: {
  repo: NotificationsRepository;
  logger: Logger;
  emailLog: boolean;
  smsLog: boolean;
}): NotificationChannel[] {
  const channels: NotificationChannel[] = [new InAppChannel(opts.repo)];
  if (opts.emailLog) channels.push(new LogEmailChannel(opts.logger));
  if (opts.smsLog) channels.push(new LogSmsChannel(opts.logger));
  return channels;
}
