import 'server-only';
import { api } from './client';
import { ConsentList, NotificationList, PhoneChallenge, UserDto } from './schemas';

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

/** The pending phone verification code (masked number and times); ok with null when none. */
export async function getPendingPhoneVerification() {
  const res = await api('/api/me/phone/verification', { schema: PhoneChallenge, auth: 'required' });
  if (!res.ok && res.error.status === 404) return { ok: true as const, status: 404, data: null };
  return res;
}
