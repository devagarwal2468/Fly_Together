'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

const ITEMS = [
  {
    href: '/',
    label: 'Flights',
    match: (p: string) => p === '/' || p.startsWith('/search'),
  },
  {
    href: '/explore',
    label: 'Explore',
    match: (p: string) => p.startsWith('/explore'),
  },
  {
    href: '/groups',
    label: 'Groups',
    match: (p: string) => p === '/groups' || p.startsWith('/groups/'),
  },
  {
    href: '/dashboard/notifications',
    label: 'Alerts',
    match: (p: string) => p.startsWith('/dashboard/notifications'),
  },
  {
    href: '/dashboard',
    label: 'Account',
    match: (p: string) =>
      (p.startsWith('/dashboard') && !p.startsWith('/dashboard/notifications')) ||
      p === '/login' ||
      p === '/register',
  },
];

/**
 * Mobile bottom navigation, 5 destinations with always-visible labels (spec §3.17). Icons are
 * rendered on the server and passed in by href, so no icon code ships to the browser.
 */
const noSubscription = () => () => {};

export function BottomNav({
  icons,
  alertsBadge,
  initialPathname,
}: {
  icons: Record<string, ReactNode>;
  /**
   * The pathname the server rendered this nav for (proxy.ts header). The nav hydrates inside a
   * Suspense boundary, sometimes after a fast client navigation already changed the route;
   * hydrating with the server's pathname keeps the markup identical, then React re-renders with
   * the live one.
   */
  initialPathname?: string | null;
  /** Server-rendered unread badge for the Alerts tab (streams in; see bottom-nav-server.tsx). */
  alertsBadge?: ReactNode;
}) {
  const live = usePathname();
  // useSyncExternalStore uses the server snapshot while hydrating and the live value afterwards.
  const pathname = useSyncExternalStore(
    noSubscription,
    () => live,
    () => initialPathname ?? live,
  );
  // Pages with their own bottom bar hide this via `data-replaces-bottom-nav` (globals.css,
  // spec §3.17), so the element tree does not depend on the route either.
  return (
    <nav
      data-bottom-nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-[45] border-t border-gray-200 bg-white safe-bottom md:hidden"
    >
      <ul className="grid h-16 grid-cols-5">
        {ITEMS.map(({ href, label, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold',
                  active
                    ? 'text-navy-900 [&_svg]:stroke-[2.25]'
                    : 'text-gray-500 hover:text-navy-800 [&_svg]:stroke-[1.75]',
                )}
              >
                {active ? (
                  <span
                    aria-hidden
                    className="absolute top-0 h-[3px] w-10 rounded-b-full bg-blue-600"
                  />
                ) : null}
                {icons[href]}
                {label}
                {href === '/dashboard/notifications' ? alertsBadge : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
