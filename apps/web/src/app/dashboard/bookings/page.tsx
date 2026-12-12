import { Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BookingStatusBadge } from '@/components/dashboard/booking-status';
import { CancelBookingButton } from '@/components/dashboard/cancel-booking';
import { DashboardSkeleton } from '@/components/dashboard/page-skeleton';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Money } from '@/components/ui/money';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { formatShortDateTime, formatTravelDate, pluralize } from '@/lib/format';
import { getMyBookings } from '@/lib/server/api/groups';
import { requireUser } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Bookings' };

async function Bookings() {
  const user = await requireUser('/dashboard/bookings');
  if (!user) return <ServiceUnavailable retryHref="/dashboard/bookings" />;
  const res = await getMyBookings();
  if (!res.ok)
    return (
      <ServiceUnavailable
        title="We couldn't load your bookings"
        retryHref="/dashboard/bookings"
        requestId={res.error.requestId}
      />
    );
  const bookings = res.data.bookings;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h2">Bookings</h1>
        <p className="mt-1 text-gray-600">
          Seats you confirmed against an airline quote. In this MVP a booking is a recorded
          commitment only: no money moves and no ticket is issued.
        </p>
      </div>
      {bookings.length === 0 ? (
        <EmptyState
          icon={<Ticket aria-hidden />}
          title="No bookings yet"
          action={
            <ButtonLink href="/dashboard" variant="secondary">
              Go to my groups
            </ButtonLink>
          }
        >
          When an airline quote arrives for one of your groups and you confirm it, the booking
          appears here.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {bookings.map((b) => {
            const g = b.group;
            const label = g
              ? `${g.originCode}→${g.destinationCode}, ${formatTravelDate(g.travelDate)}`
              : 'this group';
            return (
              <li
                key={b.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookingStatusBadge status={b.status} />
                      <span className="text-xs text-gray-600">
                        Updated {formatShortDateTime(b.updatedAt ?? b.createdAt)} IST
                      </span>
                    </div>
                    <h2 className="text-h4">
                      <Link href={`/groups/${b.groupId}`} className="hover:underline">
                        {g ? `${g.originCode} → ${g.destinationCode}` : 'Group booking'}
                      </Link>
                    </h2>
                    <p className="text-sm text-gray-600">
                      {g ? `${g.title} · ${formatTravelDate(g.travelDate)} · ` : ''}
                      {pluralize(b.seats, 'seat')}
                    </p>
                    <p className="text-xs text-gray-600">
                      Payment:{' '}
                      {b.paymentStatus === 'SIMULATED'
                        ? 'simulated commitment, no money moved'
                        : 'none'}
                    </p>
                  </div>
                  <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-2 text-sm sm:text-right">
                    {b.totalPayable != null ? (
                      <div>
                        <dt className="text-gray-600">Total</dt>
                        <dd>
                          <Money amount={b.totalPayable} kind="quote" size="md" />
                        </dd>
                      </div>
                    ) : null}
                    {b.estimatedSaving != null && b.estimatedSaving > 0 ? (
                      <div>
                        <dt className="text-gray-600">Estimated saving</dt>
                        <dd>
                          <Money
                            amount={b.estimatedSaving}
                            kind="estimate"
                            size="md"
                            basis="Compared with the solo-fare estimate recorded for this group"
                          />
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
                {b.status === 'CONFIRMED' ? (
                  <div className="mt-4 border-t border-gray-100 pt-4">
                    <CancelBookingButton bookingId={b.id} label={label} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<DashboardSkeleton label="Loading bookings" />}>
      <Bookings />
    </Suspense>
  );
}
