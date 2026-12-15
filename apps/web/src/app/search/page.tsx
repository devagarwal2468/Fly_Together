import { resolveCity } from '@ft/domain';
import type { AirportDto, FareResponse, FlightSearchResponse, GroupDto } from '@ft/contracts';
import { io } from 'next/cache';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Plus, Users } from 'lucide-react';
import {
  FlightResults,
  parseFlightView,
  type FlightView,
} from '@/components/flights/flight-results';
import { GroupCard } from '@/components/groups/group-card';
import { FeaturedGroups, FeaturedGroupsSkeleton } from '@/components/landing/featured-groups';
import { SearchCard } from '@/components/search/search-card';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { formatTravelDateLong, pluralize } from '@/lib/format';
import { localPlace, type Place } from '@/lib/places';
import { parseSearchParams, type ParsedSearch } from '@/lib/search-params';
import { searchFares, searchFlights } from '@/lib/server/api/flights';
import { searchGroups } from '@/lib/server/api/groups';

export const metadata: Metadata = {
  title: 'Search flights and groups',
  description: 'Scheduled flights on your route, direct and with connections, and groups to join.',
};

type SP = Promise<Record<string, string | string[] | undefined>>;
type Ready = ParsedSearch & { from: string; to: string; date: string };

function placeOf(list: AirportDto[]): Place {
  const codes = list.map((a) => a.code).join(',');
  const first = list[0]!;
  if (list.length === 1) {
    return { codes, label: first.city, detail: first.name, badge: first.code };
  }
  // Several airports: one metro area ("Delhi NCR" lists Delhi, Noida, Ghaziabad) is named by its
  // main airport's city; unrelated airports are listed.
  const oneMetro = first.metro !== undefined && list.every((a) => a.metro === first.metro);
  return {
    codes,
    label: oneMetro ? first.city : [...new Set(list.map((a) => a.city))].join(' / '),
    detail: `All airports · ${codes.replace(/,/g, ', ')}`,
    badge: 'ALL',
  };
}

function pageHref(p: Ready, v: FlightView): string {
  const q = new URLSearchParams({ from: p.from, to: p.to, date: p.date, seats: String(p.seats) });
  if (p.tolerance) q.set('tolerance', String(p.tolerance));
  if (v.sort !== 'best') q.set('sort', v.sort);
  if (v.maxStops === 0) q.set('stops', '0');
  if (v.airline) q.set('airline', v.airline);
  if (v.showAll) q.set('all', '1');
  return `/search?${q.toString()}`;
}

/**
 * Groups exist only between Indian airports with scheduled flights (the bundled list), one airport
 * at each end. A city with several airports searches its listed ones, at most 4 pairs.
 */
function groupRoutes(p: Ready): { from: string; to: string }[] {
  const listed = (codes: string) => codes.split(',').filter((c) => resolveCity(c)?.code === c);
  const from = listed(p.from);
  const to = listed(p.to);
  return from.flatMap((f) => to.map((t) => ({ from: f, to: t }))).slice(0, 4);
}

async function Groups({ p, route }: { p: Ready; route: string }) {
  const routes = groupRoutes(p);
  const startHref = `/groups/new?${new URLSearchParams({
    ...(routes[0] ?? { from: '', to: '' }),
    date: p.date,
    seats: String(p.seats),
  })}`;
  if (routes.length === 0) {
    return (
      <Panel>
        <p className="text-sm text-gray-600">
          Groups are for flights within India for now, so there are none on this route.
        </p>
      </Panel>
    );
  }
  const answers = await Promise.all(
    routes.map((r) =>
      searchGroups({
        ...r,
        date: p.date,
        returnDate: p.returnDate,
        seats: p.seats,
        toleranceDays: p.tolerance,
      }),
    ),
  );
  const failed = answers.find((a) => !a.ok);
  if (failed && !failed.ok) {
    return (
      <ServiceUnavailable
        title="Groups are not loading right now"
        requestId={failed.error.requestId}
      >
        <p>Flight results still work. Try again in a minute.</p>
      </ServiceUnavailable>
    );
  }
  const seen = new Set<string>();
  const groups: GroupDto[] = answers
    .flatMap((a) => (a.ok ? a.data.groups : []))
    .filter((g) => !seen.has(g.id) && seen.add(g.id))
    .sort((a, b) => a.travelDate.localeCompare(b.travelDate));
  return (
    <Panel>
      <p role="status" className="text-sm text-gray-600">
        {groups.length
          ? `${pluralize(groups.length, 'group')} for ${route} on ${p.tolerance ? 'these dates' : 'this date'}.`
          : `No group for ${route} on this date yet. Start one; others on this route can join.`}
      </p>
      {groups.length ? (
        <ul className="mt-4 space-y-4">
          {groups.map((g) => (
            <li key={g.id}>
              <GroupCard group={g} headingLevel="h3" />
            </li>
          ))}
        </ul>
      ) : null}
      <ButtonLink
        href={startHref}
        variant={groups.length ? 'secondary' : 'accent'}
        block
        className="mt-4"
        icon={<Plus aria-hidden className="size-5" />}
      >
        Start a group
      </ButtonLink>
      <p className="mt-3 text-xs text-gray-500">
        Free to start or join. You pay only if you accept the airline&apos;s group quote.
      </p>
    </Panel>
  );
}

/** Fares never fail the page: a failed call reads as "unavailable". */
async function loadFares(q: { from: string; to: string; date: string }): Promise<FareResponse> {
  const res = await searchFares(q);
  if (res.ok) return res.data;
  return {
    status: 'unavailable',
    source: { name: 'Google Flights via SerpApi', url: 'https://www.google.com/travel/flights' },
    currency: 'INR',
    retrievedAt: null,
    insights: null,
    offers: [],
  };
}

/** Streams in once prices arrive; until then the same list shows without prices. */
async function PricedFlights({
  data,
  view,
  p,
  fares,
}: {
  data: FlightSearchResponse;
  view: FlightView;
  p: Ready;
  fares: Promise<FareResponse>;
}) {
  return (
    <FlightResults
      data={data}
      view={view}
      hrefFor={(v) => pageHref(p, { ...view, showAll: false, ...v })}
      fares={await fares}
    />
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-labelledby="groups-title"
      className="rounded-2xl border border-gray-200 bg-white p-5"
    >
      <h2 id="groups-title" className="flex items-center gap-2 text-lg font-semibold text-gray-900">
        <Users aria-hidden className="size-5 text-blue-600" />
        Fly together
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

async function SearchBody({ searchParams }: { searchParams: SP }) {
  await io(); // dates are formatted relative to today
  const sp = await searchParams;
  const p = parseSearchParams(sp);
  const ready = Boolean(p.from && p.to && p.date && p.errors.length === 0);
  // Prices are slower (a live search): start them first and stream them in after the list.
  const fares = ready ? loadFares({ from: p.from!, to: p.to!, date: p.date! }) : null;
  const flights = ready ? await searchFlights({ from: p.from!, to: p.to!, date: p.date! }) : null;
  const fromPlace = p.from ? (flights?.ok ? placeOf(flights.data.from) : localPlace(p.from)) : null;
  const toPlace = p.to ? (flights?.ok ? placeOf(flights.data.to) : localPlace(p.to)) : null;
  const route = fromPlace && toPlace ? `${fromPlace.label} → ${toPlace.label}` : '';
  const view = parseFlightView(sp);

  return (
    <>
      <div className="border-b border-gray-100 bg-gray-50/60">
        <div className="container-page py-5 sm:py-6">
          <SearchCard
            key={`${p.from}-${p.to}-${p.date}-${p.seats}`}
            defaults={{
              from: fromPlace,
              to: toPlace,
              date: p.date,
              seats: p.seats,
              tolerance: p.tolerance,
            }}
          />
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
          <>
            <header className="mb-6">
              <h1 className="text-h2 text-gray-900">{route}</h1>
              <p className="mt-1 text-gray-600">
                {formatTravelDateLong(p.date!)} · {pluralize(p.seats, 'traveller')}
              </p>
            </header>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <div>
                {flights?.ok && fares ? (
                  <Suspense
                    fallback={
                      <FlightResults
                        data={flights.data}
                        view={view}
                        hrefFor={(v) => pageHref(p as Ready, { ...view, showAll: false, ...v })}
                        fares={null}
                      />
                    }
                  >
                    <PricedFlights data={flights.data} view={view} p={p as Ready} fares={fares} />
                  </Suspense>
                ) : (
                  <ServiceUnavailable
                    title="Flights are not loading right now"
                    requestId={flights?.ok === false ? flights.error.requestId : undefined}
                  >
                    <p>
                      The flight service did not answer. Your search is in the address bar; try
                      again.
                    </p>
                  </ServiceUnavailable>
                )}
              </div>
              <div className="lg:sticky lg:top-24">
                <Suspense
                  fallback={<div aria-busy="true" className="h-64 rounded-2xl bg-gray-50" />}
                >
                  <Groups p={p as Ready} route={route} />
                </Suspense>
              </div>
            </div>
          </>
        ) : (
          <section aria-labelledby="forming-title" className="space-y-5">
            <h1 id="forming-title" className="text-h3">
              Groups forming now
            </h1>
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
          <div className="h-20 rounded-2xl bg-gray-100" />
          <div className="mt-8 h-10 w-64 rounded-md bg-gray-100" />
        </div>
      }
    >
      <SearchBody searchParams={searchParams} />
    </Suspense>
  );
}
