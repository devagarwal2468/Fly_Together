import 'server-only';
import { cache } from 'react';
import { getNotifications } from './api/me';
import { getSession } from './session';

/** Unread count for the nav badge; shared by header and bottom nav within one request. */
export const getUnreadCount = cache(async (): Promise<number> => {
  const s = await getSession();
  if (s.status !== 'authenticated') return 0;
  const r = await getNotifications({ unreadOnly: true, limit: 1 });
  return r.ok ? r.data.unreadCount : 0;
});
