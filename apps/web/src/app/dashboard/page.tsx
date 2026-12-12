import { ArrowRight, Plane, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BookingStatusBadge } from '@/components/dashboard/booking-status';
import { DashboardSkeleton } from '@/components/dashboard/page-skeleton';
import { VerifyPhoneCallout } from '@/components/phone/verify-phone-callout';
import { RouteLine } from '@/components/groups/route-line';
import { SeatProgress } from '@/components/groups/seat-progress';
import { StatusTimeline } from '@/components/groups/status-timeline';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Money } from '@/components/ui/money';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { cityShortName } from '@/lib/cities';
import { perPersonFares } from '@/lib/fares';
import { formatTravelDate, pluralize } from '@/lib/format';
import { nextStep } from '@/lib/next-step';
import { asGroupStatus } from '@/lib/status';
import { DestinationPhoto } from '@/components/ui/destination-photo';
import { getMyBookings, getMyGroups } from '@/lib/server/api/groups';
import type { Booking, Group } from '@/lib/server/api/schemas';
import { requireUser } from '@/lib/server/session';

export const metadata: Metadata = { title: 'My groups' };

function MyGroupCard({ group, booking }: { group: Group; booking?: Booking }) {
  const step = nextStep(group);
  const seats = group.myMembership?.seats ?? 1;
  const f = perPersonFares(group);
  return (
    <article className="relative rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start md:justify-between">
        <div className="relative hidden aspect-square w-28 shrink-0 overflow-hidden rounded-xl bg-navy-900 sm:block">
          <DestinationPhoto code={group.destinationCode} sizes="112px" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <RouteLine from={group.originCode} to={group.destinationCode} className="max-w-xs" />
          <h3 className="font-sans text-base font-semibold text-navy-900">
            <Link
              href={`/groups/${group.id}`}
              className="after:absolute after:inset-0 after:rounded-xl"
            >
              {group.title}
            </Link>
          </h3>
          <p className="text-sm text-gray-600">
            {cityShortName(group.originCode)} → {cityShortName(group.destinationCode)} ·{' '}
            {formatTravelDate(group.travelDate)} · {pluralize(seats, 'seat')}
          </p>
          <StatusTimeline status={group.status} compact />
        </div>
        <div className="w-full space-y-3 md:w-64">
          <SeatProgress
            seatsTaken={group.seatsTaken}
            targetSize={group.targetSize}
            minGroupSize={group.minGroupSize}
            compact
          />
          {f.saving != null && f.isSaving ? (
            <p className="text-sm text-gray-700">
              Could save ~<Money amount={f.saving * seats} kind="plain" size="inline" /> for{' '}
              {pluralize(seats, 'seat')}{' '}
              <span className="text-gray-600">
                ({f.groupKind === 'quote' ? 'quote vs solo estimate' : 'estimate'})
              </span>
            </p>
          ) : null}
          {booking ? <BookingStatusBadge status={booking.status} /> : null}
        </div>
      </div>
      <div
        className={
          step.actionNeeded
            ? 'mt-5 rounded-lg bg-warning-50 p-3 text-sm text-warning-800'
            : 'mt-5 rounded-lg bg-navy-50 p-3 text-sm text-navy-800'
        }
      >
        <span className="font-semibold">{step.actionNeeded ? 'Action needed: ' : 'Next: '}</span>
        {step.you}
      </div>
    </article>
  );
}

async function Overview() {
  const user = await requireUser('/dashboard');
  if (!user) return <ServiceUnavailable retryHref="/dashboard" />;
  const [groupsRes, bookingsRes] = await Promise.all([getMyGroups(), getMyBookings()]);
  const firstName = user.name.split(/\s+/)[0];
  if (!groupsRes.ok) {
    return (
      <div className="space-y-6">
        <h1 className="text-h2">Namaste, {firstName}</h1>
        <ServiceUnavailable
          title="We couldn't load your groups"
          retryHref="/dashboard"
          requestId={groupsRes.error.requestId}
        />
      </div>
    );
  }
  const groups = groupsRes.data.groups;
  const bookings = bookingsRes.ok ? bookingsRes.data.bookings : [];
  const byGroup = new Map(bookings.map((b) => [b.groupId, b]));
  const active = groups.filter(
    (g) => !['CANCELLED', 'BOOKING_CONFIRMED'].includes(asGroupStatus(g.status)),
  );
  const past = groups.filter((g) =>
    ['CANCELLED', 'BOOKING_CONFIRMED'].includes(asGroupStatus(g.status)),
  );
  const urgent = groups.find((g) => nextStep(g).actionNeeded);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-h2">Namaste, {firstName}</h1>
          <p className="mt-1 text-gray-600">
            Your groups, what is happening, and what you need to do.
          </p>
        </div>
        <ButtonLink href="/groups/new" variant="secondary">
          Start a group
        </ButtonLink>
      </div>

      {user.phoneVerifiedAt ? null : <VerifyPhoneCallout next="/dashboard" purpose="dashboard" />}

      {urgent ? (
        <div className="flex flex-col gap-4 rounded-xl border border-warning-200 bg-warning-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-3 text-warning-800">
            <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="font-semibold">
                Respond to the airline quote for {urgent.originCode} → {urgent.destinationCode}
              </p>
              <p className="text-sm">{nextStep(urgent).you}</p>
            </div>
          </div>
          <ButtonLink
            href={`/groups/${urgent.id}#join`}
            variant="accent"
            icon={<ArrowRight aria-hidden className="size-4" />}
          >
            Review quote
          </ButtonLink>
        </div>
      ) : groups.length > 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700">
          <span className="font-semibold text-navy-900">You&apos;re all set.</span> Nothing needs
          your attention right now.
        </p>
      ) : null}

      {groups.length === 0 ? (
        <EmptyState
          icon={<Plane aria-hidden />}
          title="You haven't joined a group yet"
          action={
            <>
              <ButtonLink href="/search" variant="primary">
                Find a group
              </ButtonLink>
              <ButtonLink href="/groups/new" variant="secondary">
                Start a group
              </ButtonLink>
            </>
          }
        >
          Search your route and date. Joining is free, and you decide only after you see a real
          quote.
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="active-title" className="space-y-4">
            <h2 id="active-title" className="text-h4">
              Active{' '}
              <span className="font-sans text-sm font-medium text-gray-600">({active.length})</span>
            </h2>
            {active.length ? (
              <ul className="space-y-4">
                {active.map((g) => (
                  <li key={g.id}>
                    <MyGroupCard group={g} booking={byGroup.get(g.id)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-600">No active groups.</p>
            )}
          </section>
          {past.length ? (
            <section aria-labelledby="past-title" className="space-y-4">
              <h2 id="past-title" className="text-h4">
                Past{' '}
                <span className="font-sans text-sm font-medium text-gray-600">({past.length})</span>
              </h2>
              <ul className="space-y-4">
                {past.map((g) => (
                  <li key={g.id}>
                    <MyGroupCard group={g} booking={byGroup.get(g.id)} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton label="Loading your groups" />}>
      <Overview />
    </Suspense>
  );
}
