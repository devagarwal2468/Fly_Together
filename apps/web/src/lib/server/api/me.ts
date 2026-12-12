import 'server-only';
import { api } from './client';
import { ConsentList, NotificationList, UserDto } from './schemas';

export function getMe() {
  return api('/api/me', { schema: UserDto, auth: 'required' });
}

export function getConsents() {
  return api('/api/me/consents', { schema: ConsentList, auth: 'required' });
}

export function getNotifications(
  opts: { unreadOnly?: boolean; cursor?: string; limit?: number } = {},
) {
  return api('/api/notifications', {
    query: {
      unreadOnly: opts.unreadOnly ? 'true' : undefined,
      cursor: opts.cursor,
      limit: opts.limit,
    },
    schema: NotificationList,
    auth: 'required',
  });
}
