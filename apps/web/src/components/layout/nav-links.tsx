'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const LINKS = [
  { href: '/search', label: 'Flights' },
  { href: '/explore', label: 'Explore' },
  { href: '/groups', label: 'Groups' },
  { href: '/offers', label: 'Offers' },
  { href: '/how-it-works', label: 'How it works' },
];

/** Hook-free list, also used as the static-shell fallback (no active item). */
export function NavLinkList({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex items-center gap-1">
      {LINKS.map((l) => {
        const active =
          pathname !== null &&
          !l.href.includes('#') &&
          (pathname === l.href || pathname.startsWith(`${l.href}/`));
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative inline-flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors',
                active ? 'text-navy-900' : 'text-gray-700 hover:bg-gray-50 hover:text-navy-900',
                active &&
                  'after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-blue-600',
              )}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function NavLinks() {
  return <NavLinkList pathname={usePathname()} />;
}
