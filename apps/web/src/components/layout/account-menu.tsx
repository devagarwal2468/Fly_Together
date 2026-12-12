import { Bell, LayoutDashboard, LogOut, Shield, Ticket, UserRound } from 'lucide-react';
import Link from 'next/link';
import { logoutAction } from '@/lib/actions/auth';
import { UserMenu } from './user-menu';

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')
  ).toUpperCase();
}

const item =
  'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-navy-900 hover:bg-gray-100 focus-visible:bg-gray-100 [&_svg]:size-4 [&_svg]:text-gray-600';

/** Signed-in account menu. Rendered on the server; only the popover behaviour ships as JS. */
export function AccountMenu({
  name,
  email,
  isAdmin,
}: {
  name: string;
  email: string;
  isAdmin: boolean;
}) {
  return (
    <UserMenu label={`Account menu for ${name}`} initials={initials(name) || '?'}>
      <div className="px-3 py-2.5">
        <p className="truncate text-sm font-semibold text-navy-950">{name}</p>
        <p className="truncate text-sm text-gray-600">{email}</p>
      </div>
      <hr className="my-1 border-gray-200" />
      <ul>
        <li>
          <Link href="/dashboard" className={item}>
            <LayoutDashboard aria-hidden /> My groups
          </Link>
        </li>
        <li>
          <Link href="/dashboard/bookings" className={item}>
            <Ticket aria-hidden /> Bookings
          </Link>
        </li>
        <li>
          <Link href="/dashboard/notifications" className={item}>
            <Bell aria-hidden /> Notifications
          </Link>
        </li>
        <li>
          <Link href="/dashboard/profile" className={item}>
            <UserRound aria-hidden /> Profile &amp; privacy
          </Link>
        </li>
        {isAdmin ? (
          <li>
            <Link href="/admin" className={item}>
              <Shield aria-hidden /> Admin console
            </Link>
          </li>
        ) : null}
      </ul>
      <hr className="my-1 border-gray-200" />
      <form action={logoutAction}>
        <button type="submit" className={item}>
          <LogOut aria-hidden /> Sign out
        </button>
      </form>
    </UserMenu>
  );
}
