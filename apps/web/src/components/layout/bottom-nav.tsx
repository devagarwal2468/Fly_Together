'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const ITEMS = [
  { href: '/', label: 'Explore', match: (p: string) => p === '/' || p.startsWith('/search') },
  {
    href: '/dashboard',
    label: 'My groups',
    match: (p: string) => p === '/dashboard' || p === '/dashboard/bookings',
  },
  {
    href: '/dashboard/notifications',
    label: 'Alerts',
    match: (p: string) => p.startsWith('/dashboard/notifications'),
  },
  {
    href: '/dashboard/profile',
    label: 'Profile',
    match: (p: string) => p.startsWith('/dashboard/profile') || p === '/login' || p === '/register',
  },
];

/** Group detail pages swap the nav for their sticky action bar (spec §3.17). */
const hiddenOn = (p: string) => /^\/groups\/(?!new$)[^/]+$/.test(p) || p.startsWith('/admin');

/**
 * Mobile bottom navigation, 4 destinations with always-visible labels (spec §3.17). Icons are
 * rendered on the server and passed in by href, so no icon code ships to the browser.
 */
export function BottomNav({
  unread = 0,
  icons,
}: {
  unread?: number;
  icons: Record<string, ReactNode>;
}) {
  const pathname = usePathname();
  if (hiddenOn(pathname)) return null;
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-[45] border-t border-gray-200 bg-white safe-bottom md:hidden"
    >
      <ul className="grid h-16 grid-cols-4">
        {ITEMS.map(({ href, label, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-full flex-col items-center justify-center gap-1 text-xs font-semibold',
                  active
                    ? 'text-navy-900 [&_svg]:stroke-[2.25]'
                    : 'text-gray-500 hover:text-navy-800 [&_svg]:stroke-[1.75]',
                )}
              >
                {active ? (
                  <span
                    aria-hidden
                    className="absolute top-0 h-[3px] w-10 rounded-b-full bg-orange-600"
                  />
                ) : null}
                <span className="relative">
                  {icons[href]}
                  {href === '/dashboard/notifications' && unread > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[1.125rem] rounded-full bg-navy-900 px-1 text-center text-[0.6875rem] leading-[1.125rem] font-bold text-white ring-2 ring-white">
                      <span className="sr-only">, </span>
                      {unread > 99 ? '99+' : unread}
                      <span className="sr-only"> unread</span>
                    </span>
                  ) : null}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
