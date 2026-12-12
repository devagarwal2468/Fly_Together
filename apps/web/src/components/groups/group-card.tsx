import Link from 'next/link';
import { isOpenForJoining } from '@ft/domain';
import { CalendarDays, FlaskConical, Plane } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { DestinationPhoto } from '@/components/ui/destination-photo';
import { StatusPill } from '@/components/ui/status-pill';
import { cityShortName } from '@/lib/cities';
import { cn } from '@/lib/cn';
import { formatTravelDate } from '@/lib/format';
import { asGroupStatus } from '@/lib/status';
import type { Group } from '@/lib/server/api/schemas';
import { Countdown } from './countdown';
import { FareComparison } from './fare-comparison';
import { SeatProgress } from './seat-progress';

/**
 * The core card (design spec §3.7), with the destination photo on top (or on the left in the
 * `row` layout used by search results). The title is a stretched link; Join stays its own target.
 */
export function GroupCard({
  group,
  showJoin = true,
  headingLevel = 'h3',
  layout = 'stack',
  priorityPhoto = false,
  className,
}: {
  group: Group;
  showJoin?: boolean;
  headingLevel?: 'h2' | 'h3';
  layout?: 'stack' | 'row';
  priorityPhoto?: boolean;
  className?: string;
}) {
  const status = asGroupStatus(group.status);
  const joinable = isOpenForJoining(status) && !group.myMembership;
  const closed = status === 'CANCELLED';
  const Heading = headingLevel;
  const href = `/groups/${group.id}`;
  const row = layout === 'row';
  return (
    <article
      className={cn(
        'group/card relative flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200',
        'transition-[box-shadow,transform] duration-[var(--ft-dur-base)] hover:shadow-xl hover:ring-gray-300 motion-safe:hover:-translate-y-0.5',
        row && 'md:flex-row',
        closed && 'opacity-90 grayscale-[0.4]',
        className,
      )}
    >
      <div
        className={cn(
          'relative aspect-[16/10] shrink-0 overflow-hidden bg-navy-900',
          row && 'md:aspect-auto md:w-72 lg:w-80',
        )}
      >
        <DestinationPhoto
          code={group.destinationCode}
          priority={priorityPhoto}
          sizes={
            row
              ? '(min-width: 1024px) 320px, (min-width: 768px) 288px, 100vw'
              : '(min-width: 1024px) 384px, (min-width: 768px) 50vw, 85vw'
          }
          className="transition-transform duration-[var(--ft-dur-slower)] ease-[var(--ease-out)] motion-safe:group-hover/card:scale-[1.04]"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-navy-950/85 via-navy-950/15 to-navy-950/0"
        />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2 [&>*]:shadow-sm">
          <StatusPill status={status} />
          {group.isDemo ? (
            <Badge tone="warning" icon={<FlaskConical aria-hidden />}>
              Demo data
            </Badge>
          ) : null}
        </div>
        <p className="surface-dark absolute inset-x-4 bottom-3 text-white" aria-hidden>
          <span className="flex items-center gap-2 font-display text-2xl leading-none font-extrabold tracking-tight">
            {group.originCode}
            <Plane className="size-4 rotate-45 text-orange-300" />
            {group.destinationCode}
          </span>
          <span className="mt-1 block text-sm font-medium text-white/85">
            {cityShortName(group.originCode)} to {cityShortName(group.destinationCode)}
          </span>
        </p>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 sm:p-5">
        <header>
          <Heading className="font-sans text-base font-semibold text-navy-900 sm:text-lg">
            <Link
              href={href}
              className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-orange-600"
            >
              <span className="sr-only">
                {cityShortName(group.originCode)} to {cityShortName(group.destinationCode)}:
              </span>{' '}
              {group.title}
            </Link>
          </Heading>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-gray-600">
            <CalendarDays aria-hidden className="size-4 text-navy-400" />
            <time dateTime={group.travelDate}>{formatTravelDate(group.travelDate)}</time>
            {group.returnDate ? (
              <>
                <span aria-hidden>·</span>
                <span>
                  return{' '}
                  <time dateTime={group.returnDate}>{formatTravelDate(group.returnDate)}</time>
                </span>
              </>
            ) : (
              <>
                <span aria-hidden>·</span>
                <span>one way</span>
              </>
            )}
          </p>
          {group.myMembership ? (
            <div className="mt-2">
              <Badge tone="navy">
                You&apos;re in · {group.myMembership.seats}{' '}
                {group.myMembership.seats === 1 ? 'seat' : 'seats'}
              </Badge>
            </div>
          ) : null}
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
      </div>
    </article>
  );
}

export function GroupCardSkeleton({ layout = 'stack' }: { layout?: 'stack' | 'row' }) {
  const row = layout === 'row';
  return (
    <div
      aria-hidden
      className={cn(
        'flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200',
        row && 'md:flex-row',
      )}
    >
      <div
        className={cn(
          'aspect-[16/10] shrink-0 animate-pulse bg-gray-100',
          row && 'md:aspect-auto md:w-72 lg:w-80',
        )}
      />
      <div className="flex flex-1 flex-col gap-5 p-5">
        <div className="h-5 w-48 rounded bg-gray-100" />
        <div className="h-4 w-56 rounded bg-gray-100" />
        <div className="h-2 w-full rounded-full bg-gray-100" />
        <div className="space-y-2">
          <div className="h-5 w-full rounded bg-gray-100" />
          <div className="h-5 w-3/4 rounded bg-gray-100" />
        </div>
        <div className="h-9 w-full rounded-lg bg-gray-100" />
      </div>
    </div>
  );
}
