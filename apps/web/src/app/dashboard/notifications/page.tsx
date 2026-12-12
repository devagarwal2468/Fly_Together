import { Bell, BellRing, CircleCheck, Megaphone, UserMinus, UserPlus, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { MarkAllReadButton, MarkReadButton } from '@/components/dashboard/notification-actions';
import { DashboardSkeleton } from '@/components/dashboard/page-skeleton';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { cn } from '@/lib/cn';
import { formatRelativeTime, formatShortDateTime } from '@/lib/format';
import { getNotifications } from '@/lib/server/api/me';
import type { Notification } from '@/lib/server/api/schemas';
import { requireUser } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Notifications' };

const ICONS: Record<string, { icon: typeof Bell; tint: string }> = {
  WELCOME: { icon: BellRing, tint: 'bg-navy-50 text-navy-700' },
  GROUP_CREATED: { icon: Users, tint: 'bg-navy-50 text-navy-700' },
  MEMBER_JOINED: { icon: UserPlus, tint: 'bg-success-50 text-success-700' },
  MEMBER_LEFT: { icon: UserMinus, tint: 'bg-gray-100 text-gray-700' },
  STATUS_CHANGED: { icon: Megaphone, tint: 'bg-info-50 text-info-700' },
  QUOTE_ADDED: { icon: CircleCheck, tint: 'bg-orange-50 text-orange-700' },
  QUOTE_RESPONDED: { icon: CircleCheck, tint: 'bg-success-50 text-success-700' },
};

/** Only same-site paths from the API are used as links. */
const safeLink = (n: Notification) =>
  n.link && n.link.startsWith('/') && !n.link.startsWith('//')
    ? n.link
    : n.groupId
      ? `/groups/${n.groupId}`
      : null;

function dayLabel(iso: string, now: Date) {
  const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  const k = key(new Date(iso));
  if (k === key(now)) return 'Today';
  if (k === key(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return 'Earlier';
}

async function Inbox({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser('/dashboard/notifications');
  if (!user) return <ServiceUnavailable retryHref="/dashboard/notifications" />;
  const cursor = typeof sp.cursor === 'string' && sp.cursor.length <= 200 ? sp.cursor : undefined;
  const res = await getNotifications({ cursor, limit: 20 });
  if (!res.ok)
    return (
      <ServiceUnavailable
        title="We couldn't load your notifications"
        retryHref="/dashboard/notifications"
        requestId={res.error.requestId}
      />
    );
  const { items, unreadCount, nextCursor } = res.data;
  const now = new Date();
  const groups = new Map<string, Notification[]>();
  for (const n of items) {
    const label = dayLabel(n.createdAt, now);
    groups.set(label, [...(groups.get(label) ?? []), n]);
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-h2">Notifications</h1>
          <p className="mt-1 text-gray-600" role="status">
            {unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up.'}
          </p>
        </div>
        <MarkAllReadButton disabled={unreadCount === 0} />
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<Bell aria-hidden />} title="No notifications yet">
          We will tell you when your group moves to the next stage.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {[...groups.entries()].map(([label, list]) => (
            <section key={label} aria-label={label} className="space-y-2">
              <h2 className="font-sans text-xs font-semibold tracking-[0.08em] text-gray-600 uppercase">
                {label}
              </h2>
              <ul className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white">
                {list.map((n) => {
                  const meta = ICONS[n.type] ?? { icon: Bell, tint: 'bg-gray-100 text-gray-700' };
                  const Icon = meta.icon;
                  const href = safeLink(n);
                  const unread = !n.readAt;
                  return (
                    <li
                      key={n.id}
                      className={cn('relative flex gap-3 p-4 sm:gap-4', unread && 'bg-navy-50/70')}
                    >
                      <span
                        className={cn(
                          'grid size-10 shrink-0 place-items-center rounded-lg',
                          meta.tint,
                        )}
                      >
                        <Icon aria-hidden className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-sm font-semibold text-navy-950">
                          {unread ? (
                            <span
                              aria-hidden
                              className="size-2 shrink-0 rounded-full bg-orange-600"
                            />
                          ) : null}
                          {unread ? <span className="sr-only">Unread: </span> : null}
                          {href ? (
                            <Link
                              href={href}
                              className="after:absolute after:inset-0 hover:underline"
                            >
                              {n.title}
                            </Link>
                          ) : (
                            n.title
                          )}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-sm text-gray-600">{n.body}</p>
                        <p className="mt-1 text-xs text-gray-600">
                          <time
                            dateTime={n.createdAt}
                            title={`${formatShortDateTime(n.createdAt)} IST`}
                          >
                            {formatRelativeTime(n.createdAt, now)}
                          </time>
                        </p>
                      </div>
                      {unread ? <MarkReadButton id={n.id} title={n.title} /> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {nextCursor ? (
            <ButtonLink
              href={`/dashboard/notifications?cursor=${encodeURIComponent(nextCursor)}`}
              variant="secondary"
            >
              Older notifications
            </ButtonLink>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function NotificationsPage({ searchParams }: PageProps<'/dashboard/notifications'>) {
  return (
    <Suspense fallback={<DashboardSkeleton label="Loading notifications" />}>
      <Inbox searchParams={searchParams} />
    </Suspense>
  );
}
