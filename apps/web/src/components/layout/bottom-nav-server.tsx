import { Bell, Compass, Ticket, UserRound } from 'lucide-react';
import { headers } from 'next/headers';
import { getUnreadCount } from '@/lib/server/notifications';
import { PATHNAME_HEADER } from '@/lib/pathname-header';
import { BottomNav } from './bottom-nav';
import { UnreadBadgeView } from './unread-badge';

const ICONS = {
  '/': <Compass aria-hidden className="size-6" />,
  '/dashboard': <Ticket aria-hidden className="size-6" />,
  '/dashboard/notifications': <Bell aria-hidden className="size-6" />,
  '/dashboard/profile': <UserRound aria-hidden className="size-6" />,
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
