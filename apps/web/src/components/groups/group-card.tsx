import Link from 'next/link';
import { isOpenForJoining } from '@ft/domain';
import { FlaskConical } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { StatusPill } from '@/components/ui/status-pill';
import { cityShortName } from '@/lib/cities';
import { cn } from '@/lib/cn';
import { formatTravelDate } from '@/lib/format';
import { asGroupStatus } from '@/lib/status';
import type { Group } from '@/lib/server/api/schemas';
import { Countdown } from './countdown';
import { FareComparison } from './fare-comparison';
import { RouteLine } from './route-line';
import { SeatProgress } from './seat-progress';

/** The core card (design spec §3.7). The title is a stretched link; Join stays its own target. */
export function GroupCard({
  group,
  showJoin = true,
  headingLevel = 'h3',
  className,
}: {
  group: Group;
  showJoin?: boolean;
  headingLevel?: 'h2' | 'h3';
  className?: string;
}) {
  const status = asGroupStatus(group.status);
  const joinable = isOpenForJoining(status) && !group.myMembership;
  const closed = status === 'CANCELLED';
  const Heading = headingLevel;
  const href = `/groups/${group.id}`;
  return (
    <article
      className={cn(
        'group/card relative flex flex-col gap-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5',
        'transition-[box-shadow,transform] duration-[var(--ft-dur-fast)] hover:shadow-md motion-safe:hover:-translate-y-px',
        closed && 'bg-gray-50',
        className,
      )}
    >
      <header className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <RouteLine
            from={group.originCode}
            to={group.destinationCode}
            className="min-w-0 flex-1"
          />
          <StatusPill status={status} />
        </div>
        <div>
          <Heading className="font-sans text-base font-semibold text-navy-900">
            <Link
              href={href}
              className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-orange-600"
            >
              {group.title}
            </Link>
          </Heading>
          <p className="mt-0.5 text-sm text-gray-600">
            {cityShortName(group.originCode)} → {cityShortName(group.destinationCode)} ·{' '}
            <time dateTime={group.travelDate}>{formatTravelDate(group.travelDate)}</time>
            {group.returnDate ? (
              <>
                {' '}
                · return{' '}
                <time dateTime={group.returnDate}>{formatTravelDate(group.returnDate)}</time>
              </>
            ) : null}
          </p>
          {group.isDemo || group.myMembership ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {group.isDemo ? (
                <Badge tone="warning" icon={<FlaskConical aria-hidden />}>
                  Demo data
                </Badge>
              ) : null}
              {group.myMembership ? (
                <Badge tone="navy">
                  You&apos;re in · {group.myMembership.seats}{' '}
                  {group.myMembership.seats === 1 ? 'seat' : 'seats'}
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <SeatProgress
        seatsTaken={group.seatsTaken}
        targetSize={group.targetSize}
        minGroupSize={group.minGroupSize}
      />

      <div className="relative z-10">
        <FareComparison group={group} />
      </div>

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
        {closed ? (
          <p className="text-sm font-medium text-gray-600">This group closed without booking.</p>
        ) : isOpenForJoining(status) ? (
          <Countdown deadline={group.bookingDeadline} />
        ) : (
          <p className="text-sm font-medium text-gray-600">Joining is closed at this stage.</p>
        )}
        {showJoin && joinable ? (
          <ButtonLink
            href={`${href}#join`}
            variant="primary"
            size="sm"
            className="relative z-10 min-h-11 sm:min-h-9"
          >
            Join group
          </ButtonLink>
        ) : null}
      </footer>
    </article>
  );
}

export function GroupCardSkeleton() {
  return (
    <div
      aria-hidden
      className="flex flex-col gap-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <div className="h-7 w-40 rounded-md bg-gray-100" />
        <div className="h-5 w-20 rounded-sm bg-gray-100" />
      </div>
      <div className="h-4 w-56 rounded bg-gray-100" />
      <div className="h-2 w-full rounded-full bg-gray-100" />
      <div className="space-y-2">
        <div className="h-5 w-full rounded bg-gray-100" />
        <div className="h-5 w-3/4 rounded bg-gray-100" />
      </div>
      <div className="h-9 w-full rounded-lg bg-gray-100" />
    </div>
  );
}
