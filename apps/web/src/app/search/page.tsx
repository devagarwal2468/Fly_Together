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
import { formatTravelDateLong, pluralize, todayIst } from '@/lib/format';
import { localPlace, type Place } from '@/lib/places';
import { parseSearchParams, type ParsedSearch } from '@/lib/search-params';
import { flightCalendar, searchFares, searchFlights } from '@/lib/server/api/flights';
import { DateStrip, stripStart } from '@/components/flights/date-strip';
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
  if (v.maxStops < 2) q.set('stops', String(v.maxStops));
  if (v.airlines.length) q.set('airline', v.airlines.join(','));
  if (v.dep.length) q.set('dep', v.dep.join(','));
  if (v.arr.length) q.set('arr', v.arr.join(','));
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
  if (routes.length === 0) return null; // groups are for flights within India for now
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
    <section aria-labelledby="groups-title" className="space-y-4">
      <div className="flex flex-col gap-4 rounded-2xl border border-sun-100 bg-gradient-to-r from-sun-50 via-white to-white p-4 sm:flex-row sm:items-center sm:p-5">
        <span
          aria-hidden
          className="hidden size-11 shrink-0 place-items-center rounded-xl bg-white text-sun-600 shadow-xs ring-1 ring-sun-100 sm:grid"
        >
          <Users className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="groups-title" className="font-semibold text-gray-900">
            Fly together on this route
          </h2>
          <p role="status" className="mt-0.5 text-sm text-gray-600">
            {groups.length
              ? `${pluralize(groups.length, 'group')} for ${route} on ${p.tolerance ? 'these dates' : 'this date'}. 10 or more on one flight can ask the airline for a group fare.`
              : 'No group on this date yet. Start one: when 10 people join one flight, we ask the airline for a group fare.'}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-1 sm:items-end">
          <ButtonLink
            href={startHref}
            variant={groups.length ? 'secondary' : 'accent'}
            icon={<Plus aria-hidden className="size-5" />}
          >
            Start a group
          </ButtonLink>
          <p className="text-center text-xs text-gray-500 sm:text-right">Free to start or join</p>
        </div>
      </div>
      {groups.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.slice(0, 3).map((g) => (
            <li key={g.id}>
              <GroupCard group={g} headingLevel="h3" />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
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

/** The 7-day strip; it loads on its own, so a slow answer never holds up the flights. */
async function Dates({ p, view }: { p: Ready; view: FlightView }) {
  const today = todayIst(new Date());
  const res = await flightCalendar({
    from: p.from,
    to: p.to,
    start: stripStart(p.date, today),
    days: 7,
  });
  if (!res.ok) return null;
  return (
    <DateStrip
      days={res.data.days}
      current={p.date}
      today={today}
      hrefFor={(date) => pageHref({ ...p, date }, { ...view, showAll: false })}
    />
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
  // A new route or date mounts fresh boundaries, so the old results never linger while the new
  // ones load (a boundary that is already showing would otherwise wait for the slow prices).
  const searchKey = `${p.from}|${p.to}|${p.date}`;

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
            <div className="mb-5 min-h-[4.75rem]">
              <Suspense key={searchKey} fallback={null}>
                <Dates p={p as Ready} view={view} />
              </Suspense>
            </div>
            <div id="groups" className="mb-8 scroll-mt-24 empty:hidden">
              <Suspense
                key={`${searchKey}|${p.seats}|${p.tolerance}`}
                fallback={<div aria-busy="true" className="h-24 rounded-2xl bg-gray-50" />}
              >
                <Groups p={p as Ready} route={route} />
              </Suspense>
            </div>
            {flights?.ok && fares ? (
              <Suspense
                key={searchKey}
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
                  The flight service did not answer. Your search is in the address bar; try again.
                </p>
              </ServiceUnavailable>
            )}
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
