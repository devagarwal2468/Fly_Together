'use client';

import { BarChart3, Layers, Ticket, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const ITEMS = [
  { href: '/admin', label: 'Overview', icon: BarChart3, exact: true },
  { href: '/admin/groups', label: 'Groups', icon: Layers, exact: false },
  { href: '/admin/bookings', label: 'Bookings', icon: Ticket, exact: false },
  { href: '/admin/users', label: 'Users', icon: Users, exact: false },
];

/** Sidebar on large screens, a scrollable tab row on small ones. Quieter than the content. */
export function AdminNav() {
  const pathname = usePathname();
  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);
  return (
    <nav aria-label="Admin">
      <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:px-0">
        {ITEMS.map(({ href, label, icon: Icon, exact }) => {
          const active = isActive(href, exact);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors',
                  active
                    ? 'bg-white text-navy-950 shadow-xs ring-1 ring-gray-200'
                    : 'text-gray-700 hover:bg-gray-100 hover:text-navy-900',
                )}
              >
                <Icon
                  aria-hidden
                  className={cn('size-4', active ? 'text-orange-600' : 'text-gray-500')}
                />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
