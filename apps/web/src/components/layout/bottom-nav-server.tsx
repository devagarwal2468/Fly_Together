import { Bell, Compass, Plane, UserRound, Users } from 'lucide-react';
import { headers } from 'next/headers';
import { getUnreadCount } from '@/lib/server/notifications';
import { PATHNAME_HEADER } from '@/lib/pathname-header';
import { BottomNav } from './bottom-nav';
import { UnreadBadgeView } from './unread-badge';

const ICONS = {
  '/': <Plane aria-hidden className="size-6" />,
  '/explore': <Compass aria-hidden className="size-6" />,
  '/groups': <Users aria-hidden className="size-6" />,
  '/dashboard/notifications': <Bell aria-hidden className="size-6" />,
  '/dashboard': <UserRound aria-hidden className="size-6" />,
};

/**
 * Render inside <Suspense> (layout.tsx): the unread count reads cookies and the nav reads the
 * pathname, both request data. The pathname proxy.ts saw is passed down so hydration matches the
 * server HTML even if the client router has already moved on (see BottomNav).
 */
export async function SiteBottomNav() {
  const [unread, h] = await Promise.all([getUnreadCount(), headers()]);
  return (
    <BottomNav
      icons={ICONS}
      initialPathname={h.get(PATHNAME_HEADER)}
      alertsBadge={<UnreadBadgeView count={unread} />}
    />
  );
}
