import { io } from 'next/cache';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CalendarSearch, Plus } from 'lucide-react';
import { GroupCard, GroupCardSkeleton } from '@/components/groups/group-card';
import { FeaturedGroups, FeaturedGroupsSkeleton } from '@/components/landing/featured-groups';
import { SearchAside } from '@/components/search/search-aside';
import { SearchCard } from '@/components/search/search-card';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { cityShortName } from '@/lib/cities';
import { cn } from '@/lib/cn';
import { formatTravelDate, pluralize } from '@/lib/format';
import { parseSearchParams, searchHref, type ParsedSearch } from '@/lib/search-params';
import { searchGroups } from '@/lib/server/api/groups';

export const metadata: Metadata = {
  title: 'Find a travel group',
  description: 'Search groups of travellers flying your route on your date.',
};

type SP = Promise<Record<string, string | string[] | undefined>>;

const TOL_LABEL = ['Exact date', '± 1 day', '± 2 days', '± 3 days'];

function ToleranceLinks({ p }: { p: ParsedSearch & { from: string; to: string; date: string } }) {
  return (
    <nav aria-label="Date flexibility" className="flex flex-wrap gap-1.5">
      {TOL_LABEL.map((label, t) => (
        <Link
          key={t}
          href={searchHref({ ...p, tolerance: t })}
          aria-current={p.tolerance === t ? 'true' : undefined}
          scroll={false}
          className={cn(
            'inline-flex h-9 items-center rounded-full border px-3 text-sm font-medium transition-colors',
            p.tolerance === t
              ? 'border-navy-900 bg-navy-900 text-white'
              : 'border-gray-300 bg-white text-navy-800 hover:border-gray-400',
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

async function Results({ p }: { p: ParsedSearch & { from: string; to: string; date: string } }) {
  const res = await searchGroups({
    from: p.from,
    to: p.to,
    date: p.date,
    returnDate: p.returnDate,
    seats: p.seats,
    toleranceDays: p.tolerance,
  });
  const route = `${cityShortName(p.from)} → ${cityShortName(p.to)}`;
  if (!res.ok) {
    return (
      <ServiceUnavailable
        title="We couldn't search groups right now"
        retryHref={searchHref(p)}
        requestId={res.error.requestId}
      >
        <p>
          The group service did not respond. Your search is saved in the address bar, so you can
          retry.
        </p>
      </ServiceUnavailable>
    );
  }
  const groups = res.data.groups;
  const startHref = `/groups/new?${new URLSearchParams({ from: p.from, to: p.to, date: p.date, seats: String(p.seats) })}`;
  return (
    <div className="space-y-5">
      <p role="status" className="text-sm text-gray-700">
        <span className="font-semibold text-navy-950">
          {pluralize(groups.length, 'group')} found
        </span>{' '}
        for {route} · {formatTravelDate(p.date)}
        {p.tolerance ? ` ± ${p.tolerance} ${p.tolerance === 1 ? 'day' : 'days'}` : ''}
        {p.returnDate ? ` · return ${formatTravelDate(p.returnDate)}` : ''}
        {groups.length > 0
          ? p.returnDate
            ? '. One-way groups are included too. Join one, or start your own if none fits.'
            : '. Groups with a return date are included too. Join one, or start your own if none fits.'
          : ''}
      </p>
      {groups.length === 0 ? (
        <EmptyState
          icon={<CalendarSearch aria-hidden />}
          title={`No group for ${route} on ${formatTravelDate(p.date)} yet`}
          action={
            <>
              <ButtonLink
                href={startHref}
                variant="accent"
                icon={<Plus aria-hidden className="size-5" />}
              >
                Start a group for this route
              </ButtonLink>
              {p.tolerance < 3 ? (
                <ButtonLink href={searchHref({ ...p, tolerance: 3 })} variant="secondary">
                  Look ± 3 days
                </ButtonLink>
              ) : null}
            </>
          }
        >
          Start one and other travellers on this route can find and join it. It&apos;s free, and
          nobody pays anything unless they confirm an airline quote.
        </EmptyState>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ul className="grid gap-4">
            {groups.map((g, i) => (
              <li key={g.id}>
                <GroupCard
                  group={g}
                  headingLevel="h2"
                  layout="row"
                  priorityPhoto={i === 0}
                  className="h-full"
                />
              </li>
            ))}
          </ul>
          <SearchAside route={route} startHref={startHref} />
        </div>
      )}
    </div>
  );
}

async function SearchBody({ searchParams }: { searchParams: SP }) {
  await io(); // dates are formatted relative to today
  const p = parseSearchParams(await searchParams);
  const ready = p.from && p.to && p.date && p.errors.length === 0;
  return (
    <>
      <div className="border-b border-gray-200 bg-navy-50/60">
        <div className="container-page py-6 sm:py-8">
          <h1 className="text-h2 sm:text-h1">
            {ready ? (
              <>
                {p.from} <span className="text-navy-400">→</span> {p.to}
              </>
            ) : (
              'Find a travel group'
            )}
          </h1>
          <p className="mt-1 text-gray-600">
            {ready
              ? `${cityShortName(p.from!)} to ${cityShortName(p.to!)} · ${formatTravelDate(p.date!)}${p.returnDate ? ` · return ${formatTravelDate(p.returnDate)}` : ''} · ${pluralize(p.seats, 'traveller')}`
              : 'Search by route and date. Groups within a few days of your date can be included.'}
          </p>
          <div className="mt-5">
            <SearchCard
              key={`${p.from}-${p.to}-${p.date}-${p.seats}-${p.tolerance}`}
              defaults={{
                from: p.from,
                to: p.to,
                date: p.date,
                returnDate: p.returnDate,
                seats: p.seats,
                tolerance: p.tolerance,
              }}
              ctaLabel="Search groups"
              ctaVariant="primary"
              showTolerance={!ready}
              compact
            />
          </div>
        </div>
      </div>
      <div className="container-page py-8 sm:py-10">
        {p.errors.length > 0 && !p.empty ? (
          <Alert tone="warning" role="alert" title="Check your search" className="mb-6">
            <ul className="list-disc pl-4">
              {p.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {ready ? (
          <div className="space-y-6">
            <ToleranceLinks p={p as ParsedSearch & { from: string; to: string; date: string }} />
            <Suspense
              key={searchHref(p as ParsedSearch & { from: string; to: string; date: string })}
              fallback={
                <div
                  className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
                  aria-busy="true"
                  aria-label="Searching groups"
                >
                  <div className="grid gap-4">
                    <GroupCardSkeleton layout="row" />
                    <GroupCardSkeleton layout="row" />
                  </div>
                  <div
                    aria-hidden
                    className="hidden h-72 rounded-2xl border border-gray-200 bg-navy-50/60 lg:block"
                  />
                </div>
              }
            >
              <Results p={p as ParsedSearch & { from: string; to: string; date: string }} />
            </Suspense>
          </div>
        ) : (
          <section aria-labelledby="forming-title" className="space-y-5">
            <h2 id="forming-title" className="text-h3">
              Groups forming now
            </h2>
            <Suspense fallback={<FeaturedGroupsSkeleton />}>
              <FeaturedGroups />
            </Suspense>
          </section>
        )}
      </div>
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<'/search'>) {
  return (
    <Suspense
      fallback={
        <div className="container-page py-10" aria-busy="true">
          <div className="h-10 w-64 rounded-md bg-gray-100" />
          <div className="mt-6 h-20 rounded-2xl bg-gray-100" />
        </div>
      }
    >
      <SearchBody searchParams={searchParams} />
    </Suspense>
  );
}
