import { Bell } from 'lucide-react';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { ButtonLink } from '@/components/ui/button';
import { getUnreadCount } from '@/lib/server/notifications';
import { getSession } from '@/lib/server/session';
import { HeaderShell } from './header-shell';
import { NavLinkList, NavLinks } from './nav-links';
import { AccountMenu } from './account-menu';

/**
 * The active-link state depends on the URL, so it renders at request time. Rendering it in the
 * prerender instead would complete a Suspense boundary inside the static shell, which makes React
 * emit an inline script without the request's CSP nonce.
 */
async function RequestNavLinks() {
  await connection();
  return <NavLinks />;
}

async function HeaderSession() {
  const session = await getSession();
  if (session.status !== 'authenticated') {
    return (
      <>
        <ButtonLink href="/groups/new" variant="secondary" size="sm" className="max-md:hidden">
          Start a group
        </ButtonLink>
        <ButtonLink href="/login" variant="ghost" size="sm" className="min-h-11 md:min-h-9">
          Sign in
        </ButtonLink>
      </>
    );
  }
  const unread = await getUnreadCount();
  const { user } = session;
  return (
    <>
      <ButtonLink href="/groups/new" variant="secondary" size="sm" className="max-md:hidden">
        Start a group
      </ButtonLink>
      <Link
        href="/dashboard/notifications"
        className="relative grid size-11 place-items-center rounded-full text-navy-800 hover:bg-gray-100"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell aria-hidden className="size-5" />
        {unread > 0 ? (
          <span
            aria-hidden
            className="absolute top-1.5 right-1 min-w-5 rounded-full bg-navy-900 px-1.5 text-center text-xs leading-5 font-semibold text-white ring-2 ring-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </Link>
      <AccountMenu name={user.name} email={user.email} isAdmin={user.role === 'ADMIN'} />
    </>
  );
}

export function SiteHeader() {
  return (
    <HeaderShell>
      <div className="container-page flex h-14 items-center gap-6 lg:h-16">
        <Wordmark />
        <nav aria-label="Primary" className="hidden lg:block">
          <Suspense fallback={<NavLinkList pathname={null} />}>
            <RequestNavLinks />
          </Suspense>
        </nav>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Suspense fallback={<div className="h-9 w-24 rounded-lg bg-gray-100" aria-hidden />}>
            <HeaderSession />
          </Suspense>
        </div>
      </div>
    </HeaderShell>
  );
}
