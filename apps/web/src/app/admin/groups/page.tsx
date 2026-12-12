import { ALL_STATUSES, type GroupStatus } from '@ft/domain';
import { ChevronRight, FlaskConical, Layers } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { MiniProgress } from '@/components/admin/mini-progress';
import { AdminPageHeader, AdminSkeleton } from '@/components/admin/page-header';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { StatusPill } from '@/components/ui/status-pill';
import { cn } from '@/lib/cn';
import { formatShortDateTime, formatTravelDate } from '@/lib/format';
import { getAdminGroups } from '@/lib/server/api/admin';
import { requireAdmin } from '@/lib/server/session';
import { STATUS_SHORT } from '@/lib/status';

export const metadata: Metadata = { title: 'Admin · Groups' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function href(status?: string, cursor?: string) {
  const q = new URLSearchParams();
  if (status) q.set('status', status);
  if (cursor) q.set('cursor', cursor);
  const s = q.toString();
  return s ? `/admin/groups?${s}` : '/admin/groups';
}

async function GroupsTable({ searchParams }: { searchParams: SP }) {
  const user = await requireAdmin('/admin/groups');
  if (!user) return <ServiceUnavailable retryHref="/admin/groups" />;
  const sp = await searchParams;
  const rawStatus = one(sp.status);
  const status =
    rawStatus && (ALL_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as GroupStatus)
      : undefined;
  const cursor = one(sp.cursor)?.slice(0, 200);
  const res = await getAdminGroups({ status, cursor, limit: 25 });

  return (
    <div className="space-y-4">
      <nav
        aria-label="Filter by status"
        className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]"
      >
        <ul className="flex gap-1.5">
          {[undefined, ...ALL_STATUSES].map((s) => {
            const active = s === status;
            return (
              <li key={s ?? 'all'} className="shrink-0">
                <Link
                  href={href(s)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-9 items-center rounded-full border px-3 text-sm font-medium',
                    active
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-gray-300 bg-white text-navy-800 hover:border-gray-400',
                  )}
                >
                  {s ? STATUS_SHORT[s] : 'All'}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {!res.ok ? (
        <ServiceUnavailable
          title="Groups could not be loaded"
          retryHref={href(status, cursor)}
          requestId={res.error.requestId}
        />
      ) : res.data.groups.length === 0 ? (
        <EmptyState
          icon={<Layers aria-hidden />}
          title={status ? `No groups with status “${STATUS_SHORT[status]}”` : 'No groups yet'}
          action={
            status ? (
              <ButtonLink href="/admin/groups" variant="secondary" size="sm">
                Clear filter
              </ButtonLink>
            ) : undefined
          }
        >
          Groups appear here as soon as travellers create them.
        </EmptyState>
      ) : (
        <>
          {/* Desktop: a real table. */}
          <div className="hidden overflow-hidden rounded-xl border border-gray-200 bg-white md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Groups{status ? ` with status ${STATUS_SHORT[status]}` : ''}
              </caption>
              <thead className="sticky top-16">
                <tr className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
                  <th scope="col" className="px-4 py-3">
                    Route
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Travel date
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Travellers
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Min
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Deadline (IST)
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {res.data.groups.map((g) => (
                  <tr key={g.id} className="relative hover:bg-gray-50">
                    <th scope="row" className="px-4 py-3 text-left">
                      <span className="block text-xs font-semibold tracking-wide text-gray-600">
                        {g.originCode} → {g.destinationCode}
                      </span>
                      <Link
                        href={`/admin/groups/${g.id}`}
                        className="block max-w-64 truncate font-semibold text-navy-950 after:absolute after:inset-0 hover:underline"
                      >
                        {g.title}
                      </Link>
                      {g.isDemo ? (
                        <Badge tone="warning" icon={<FlaskConical aria-hidden />} className="mt-1">
                          Demo data
                        </Badge>
                      ) : null}
                    </th>
                    <td className="px-4 py-3 whitespace-nowrap text-navy-900">
                      {formatTravelDate(g.travelDate)}
                    </td>
                    <td className="px-4 py-3">
                      <MiniProgress value={g.seatsTaken} max={g.targetSize} min={g.minGroupSize} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{g.minGroupSize}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={g.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                      {formatShortDateTime(g.bookingDeadline)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ChevronRight aria-hidden className="ml-auto size-4 text-gray-400" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile: stacked cards, no horizontal scrolling. */}
          <ul className="space-y-3 md:hidden">
            {res.data.groups.map((g) => (
              <li key={g.id} className="relative rounded-xl border border-gray-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  {/* Same as the desktop table: the route, then the title as the link (several
                      groups can share a route, so the route alone is ambiguous). */}
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold tracking-wide text-gray-600">
                      {g.originCode} → {g.destinationCode}
                    </span>
                    <Link
                      href={`/admin/groups/${g.id}`}
                      className="block font-display text-lg font-bold break-words text-navy-950 after:absolute after:inset-0"
                    >
                      {g.title}
                    </Link>
                  </div>
                  <StatusPill status={g.status} />
                </div>
                <p className="mt-1 text-sm text-gray-600">
                  {formatTravelDate(g.travelDate)} · min {g.minGroupSize} · deadline{' '}
                  {formatShortDateTime(g.bookingDeadline)} IST
                </p>
                <div className="mt-3 flex items-center justify-between">
                  <MiniProgress value={g.seatsTaken} max={g.targetSize} min={g.minGroupSize} />
                  {g.isDemo ? <Badge tone="warning">Demo data</Badge> : null}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex justify-between gap-3">
            {cursor ? (
              <ButtonLink href={href(status)} variant="ghost" size="sm">
                First page
              </ButtonLink>
            ) : (
              <span />
            )}
            {res.data.nextCursor ? (
              <ButtonLink href={href(status, res.data.nextCursor)} variant="secondary" size="sm">
                Next page
              </ButtonLink>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminGroupsPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Groups"
        description="Every group, newest first. Open a group to edit estimates, add quotes or change status."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <GroupsTable searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
