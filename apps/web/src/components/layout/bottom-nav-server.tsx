import { Bell, Compass, Ticket, UserRound } from 'lucide-react';
import { getUnreadCount } from '@/lib/server/notifications';
import { BottomNav } from './bottom-nav';

const ICONS = {
  '/': <Compass aria-hidden className="size-6" />,
  '/dashboard': <Ticket aria-hidden className="size-6" />,
  '/dashboard/notifications': <Bell aria-hidden className="size-6" />,
  '/dashboard/profile': <UserRound aria-hidden className="size-6" />,
};

export async function BottomNavWithCount() {
  const unread = await getUnreadCount();
  return <BottomNav unread={unread} icons={ICONS} />;
}
