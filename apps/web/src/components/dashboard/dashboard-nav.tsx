'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const TABS = [
  { href: '/dashboard', label: 'My groups' },
  { href: '/dashboard/bookings', label: 'Bookings' },
  { href: '/dashboard/notifications', label: 'Notifications' },
  { href: '/dashboard/profile', label: 'Profile & privacy' },
];

export function DashboardNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Account" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
      <ul className="flex min-w-max gap-1 border-b border-gray-200">
        {TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative inline-flex h-11 items-center px-3 text-sm font-medium whitespace-nowrap',
                  active ? 'text-navy-950' : 'text-gray-600 hover:text-navy-900',
                  active &&
                    'after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-orange-600',
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
