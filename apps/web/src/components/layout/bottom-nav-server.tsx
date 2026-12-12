import { getUnreadCount } from '@/lib/server/notifications';
import { BottomNav } from './bottom-nav';

export async function BottomNavWithCount() {
  const unread = await getUnreadCount();
  return <BottomNav unread={unread} />;
}
