import { io } from 'next/cache';
import Link from 'next/link';
import { FlaskConical, Plane } from 'lucide-react';
import { GroupCard, GroupCardSkeleton } from '@/components/groups/group-card';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { formatTimeOfDay } from '@/lib/format';
import { getFeaturedGroups } from '@/lib/server/api/groups';

/**
 * `carousel` (home page): one row that scrolls sideways on a phone. `grid` (the groups page):
 * every group stacked, so nothing hides off screen.
 */
export async function FeaturedGroups({
  layout = 'carousel',
  limit = 6,
}: { layout?: 'carousel' | 'grid'; limit?: number } = {}) {
  // Renders the request-time clock ('Updated 14:05 IST'), so keep it out of the static shell.
  await io();
  const res = await getFeaturedGroups(limit);
  if (!res.ok) {
    return (
      <ServiceUnavailable title="Live groups are unavailable right now" retryHref="/">
        <p>We couldn&apos;t load groups that are forming. You can still search for your route.</p>
      </ServiceUnavailable>
    );
  }
  const groups = res.data.groups;
  const hasDemo = groups.some((g) => g.isDemo);
  if (groups.length === 0) {
    return (
      <EmptyState
        icon={<Plane aria-hidden />}
        title="No groups are forming yet"
        action={
          <ButtonLink href="/groups/new" variant="accent">
            Start the first group for your route
          </ButtonLink>
        }
      >
        Groups appear here as soon as travellers start them. Nothing on this list is invented.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
        <p>Updated {formatTimeOfDay(new Date())} IST</p>
        {hasDemo ? (
          <p className="inline-flex items-center gap-1.5 font-medium text-warning-800">
            <FlaskConical aria-hidden className="size-4" />
            Groups marked &ldquo;Demo data&rdquo; are samples, not real travellers.
          </p>
        ) : null}
      </div>
      <ul
        className={
          layout === 'grid'
            ? 'grid gap-4 md:grid-cols-2 lg:grid-cols-3'
            : '-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3'
        }
      >
        {groups.map((g) => (
          <li
            key={g.id}
            className={layout === 'grid' ? '' : 'w-[85%] shrink-0 snap-start md:w-auto'}
          >
            <GroupCard group={g} className="h-full" />
          </li>
        ))}
      </ul>
      {groups.length < 3 ? (
        <p className="text-sm text-gray-600">
          Don&apos;t see your route?{' '}
          <Link
            href="/groups/new"
            className="font-semibold text-navy-600 underline underline-offset-2"
          >
            Start the first group for it
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

export function FeaturedGroupsSkeleton() {
  return (
    <div
      className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
      aria-label="Loading groups"
    >
      <GroupCardSkeleton />
      <div className="hidden md:block">
        <GroupCardSkeleton />
      </div>
      <div className="hidden lg:block">
        <GroupCardSkeleton />
      </div>
    </div>
  );
}
