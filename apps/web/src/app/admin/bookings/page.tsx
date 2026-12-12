import { Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BOOKING_STATUS_LABELS } from '@/components/admin/admin-format';
import { BookingStatusForm } from '@/components/admin/booking-status-form';
import { AdminPageHeader, AdminSkeleton } from '@/components/admin/page-header';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Money } from '@/components/ui/money';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { cn } from '@/lib/cn';
import { formatShortDateTime, formatTravelDate } from '@/lib/format';
import { getAdminBookings } from '@/lib/server/api/admin';
import { requireAdmin } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Admin · Bookings' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function href(status?: string, groupId?: string) {
  const q = new URLSearchParams();
  if (status) q.set('status', status);
  if (groupId) q.set('groupId', groupId);
  const s = q.toString();
  return s ? `/admin/bookings?${s}` : '/admin/bookings';
}

async function Bookings({ searchParams }: { searchParams: SP }) {
  const user = await requireAdmin('/admin/bookings');
  if (!user) return <ServiceUnavailable retryHref="/admin/bookings" />;
  const sp = await searchParams;
  const rawStatus = one(sp.status);
  const status = rawStatus && rawStatus in BOOKING_STATUS_LABELS ? rawStatus : undefined;
  const rawGroup = one(sp.groupId);
  const groupId = rawGroup && /^[A-Za-z0-9-]{1,64}$/.test(rawGroup) ? rawGroup : undefined;
  const res = await getAdminBookings({ status, groupId });

  return (
    <div className="space-y-4">
      <nav
        aria-label="Filter by booking status"
        className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]"
      >
        <ul className="flex gap-1.5">
          {[undefined, ...Object.keys(BOOKING_STATUS_LABELS)].map((s) => (
            <li key={s ?? 'all'} className="shrink-0">
              <Link
                href={href(s, groupId)}
                aria-current={s === status ? 'page' : undefined}
                className={cn(
                  'inline-flex h-9 items-center rounded-full border px-3 text-sm font-medium',
                  s === status
                    ? 'border-navy-900 bg-navy-900 text-white'
                    : 'border-gray-300 bg-white text-navy-800 hover:border-gray-400',
                )}
              >
                {s ? BOOKING_STATUS_LABELS[s] : 'All'}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {groupId ? (
        <p className="text-sm text-gray-600">
          Showing one group.{' '}
          <Link
            href={href(status)}
            className="font-semibold text-navy-600 underline underline-offset-2"
          >
            Show all groups
          </Link>
        </p>
      ) : null}
      {!res.ok ? (
        <ServiceUnavailable
          title="Bookings could not be loaded"
          retryHref={href(status, groupId)}
          requestId={res.error.requestId}
        />
      ) : res.data.bookings.length === 0 ? (
        <EmptyState
          icon={<Ticket aria-hidden />}
          title="No bookings match"
          action={
            status || groupId ? (
              <ButtonLink href="/admin/bookings" variant="secondary" size="sm">
                Clear filters
              </ButtonLink>
            ) : undefined
          }
        >
          A booking appears when a member confirms an airline quote. In this MVP no money moves.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[52rem] text-sm">
            <caption className="sr-only">Booking requests</caption>
            <thead>
              <tr className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
                <th scope="col" className="px-4 py-3">
                  Group
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Seats
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Total
                </th>
                <th scope="col" className="px-4 py-3">
                  Passengers (as on ID)
                </th>
                <th scope="col" className="px-4 py-3">
                  Updated
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {res.data.bookings.map((b) => (
                <tr key={b.id} className="align-top hover:bg-gray-50">
                  <th scope="row" className="px-4 py-3 text-left">
                    <Link
                      href={`/admin/groups/${b.groupId}`}
                      className="font-semibold text-navy-950 hover:underline"
                    >
                      {b.group ? `${b.group.originCode} → ${b.group.destinationCode}` : 'Group'}
                    </Link>
                    {b.group ? (
                      <span className="block text-xs font-normal text-gray-600">
                        {formatTravelDate(b.group.travelDate)}
                      </span>
                    ) : null}
                  </th>
                  <td className="px-4 py-3 text-right tabular-nums">{b.seats}</td>
                  <td className="px-4 py-3 text-right">
                    {b.totalPayable != null ? (
                      <Money amount={b.totalPayable} kind="paid" size="sm" />
                    ) : (
                      '—'
                    )}
                    {b.paymentStatus === 'SIMULATED' ? (
                      <span className="block text-xs text-gray-600">simulated, no payment</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-navy-900">
                    {b.passengerNames?.length ? (
                      b.passengerNames.join(', ')
                    ) : (
                      <span className="text-gray-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                    {formatShortDateTime(b.updatedAt ?? b.createdAt)}
                  </td>
                  <td className="px-4 py-2">
                    <BookingStatusForm bookingId={b.id} status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AdminBookingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Bookings"
        description="Booking requests recorded when members confirm a quote. Simulated: no payment is taken."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Bookings searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
