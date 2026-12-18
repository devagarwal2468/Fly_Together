import { resolveCity } from '@ft/domain';
import type { AirportDto, FareResponse, FlightSearchResponse, GroupDto } from '@ft/contracts';
import { io } from 'next/cache';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CalendarDays, Plus, Users } from 'lucide-react';
import {
  FlightResults,
  parseFlightView,
  type FlightView,
} from '@/components/flights/flight-results';
import { GroupCard } from '@/components/groups/group-card';
import { FeaturedGroups, FeaturedGroupsSkeleton } from '@/components/landing/featured-groups';
import { CollapsibleSearch } from '@/components/search/collapsible-search';
import { SearchCard } from '@/components/search/search-card';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { cn } from '@/lib/cn';
import { formatTravelDate, formatTravelDateLong, pluralize, todayIst } from '@/lib/format';
import { localPlace, type Place } from '@/lib/places';
import { parseSearchParams, type ParsedSearch } from '@/lib/search-params';
import { flightCalendar, searchFares, searchFlights } from '@/lib/server/api/flights';
import { DateStrip, stripStart } from '@/components/flights/date-strip';
import {
  daysInMonth,
  isMonth,
  MonthCalendar,
  shiftMonth,
} from '@/components/flights/month-calendar';
import { searchGroups } from '@/lib/server/api/groups';

export const metadata: Metadata = {
  title: 'Search flights and groups',
  description: 'Scheduled flights on your route, direct and with connections, and groups to join.',
};

type SP = Promise<Record<string, string | string[] | undefined>>;
type Ready = ParsedSearch & { from: string; to: string; date: string };

/** The `cal` query value when it names a month ("2027-01"), else null. */
function calParam(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  return isMonth(s) ? s : null;
}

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

function pageHref(p: Ready, v: FlightView, cal?: string): string {
  const q = new URLSearchParams({ from: p.from, to: p.to, date: p.date, seats: String(p.seats) });
  if (p.returnDate) q.set('returnDate', p.returnDate);
  if (p.returnDate && p.leg === 'back') q.set('leg', 'back');
  if (p.tolerance) q.set('tolerance', String(p.tolerance));
  if (v.sort !== 'best') q.set('sort', v.sort);
  if (v.maxStops < 2) q.set('stops', String(v.maxStops));
  if (v.airlines.length) q.set('airline', v.airlines.join(','));
  if (v.dep.length) q.set('dep', v.dep.join(','));
  if (v.arr.length) q.set('arr', v.arr.join(','));
  if (v.maxLayover !== null) q.set('lay', String(v.maxLayover));
  if (v.showAll) q.set('all', '1');
  if (cal) q.set('cal', cal);
  return `/search?${q.toString()}`;
}

/**
 * The way the results show: on a return trip's "back" leg the route is reversed and the date is
 * the return date. Groups follow the leg shown; only the outbound leg carries the return date.
 */
function legOf(p: Ready): Ready {
  if (p.leg !== 'back' || !p.returnDate) return p;
  return { ...p, from: p.to, to: p.from, date: p.returnDate, returnDate: null };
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
      <div className="flex flex-col gap-3 rounded-2xl border border-sun-100 bg-gradient-to-r from-sun-50 via-white to-white px-4 py-3 sm:flex-row sm:items-center sm:px-5">
        <span
          aria-hidden
          className="hidden size-9 shrink-0 place-items-center rounded-lg bg-white text-sun-600 shadow-xs ring-1 ring-sun-100 sm:grid"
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
        <ButtonLink
          href={startHref}
          variant={groups.length ? 'secondary' : 'accent'}
          icon={<Plus aria-hidden className="size-5" />}
          className="shrink-0"
        >
          Start a group · free
        </ButtonLink>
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
async function Dates({ p, view, cal }: { p: Ready; view: FlightView; cal: string | null }) {
  const today = todayIst(new Date());
  const cur = legOf(p);
  const back = cur !== p;
  // On the way back, days before the outbound flight make no sense.
  const floor = back ? p.date : today;
  const last = shiftMonth(floor.slice(0, 7), 11);
  const month = cal
    ? cal < floor.slice(0, 7)
      ? floor.slice(0, 7)
      : cal > last
        ? last
        : cal
    : null;
  const monthStart = month ? (`${month}-01` < floor ? floor : `${month}-01`) : null;
  const [res, monthRes] = await Promise.all([
    flightCalendar({ from: cur.from, to: cur.to, start: stripStart(cur.date, floor), days: 7 }),
    month && monthStart
      ? flightCalendar({
          from: cur.from,
          to: cur.to,
          start: monthStart,
          days: daysInMonth(month) - Number(monthStart.slice(8)) + 1,
        })
      : null,
  ]);
  if (!res.ok) return null;
  const dayHref = (date: string) =>
    pageHref(
      back
        ? { ...p, returnDate: date }
        : // Moving the outbound past the return date drops the return date.
          { ...p, date, returnDate: p.returnDate && p.returnDate < date ? null : p.returnDate },
      { ...view, showAll: false },
    );
  const keep = { ...view, showAll: false };
  return (
    <div>
      <DateStrip days={res.data.days} current={cur.date} today={floor} hrefFor={dayHref} />
      {month && monthRes?.ok ? (
        <section
          aria-label="Whole month"
          className="mt-3 max-w-xl rounded-2xl border border-gray-200 bg-white p-3 sm:p-4"
        >
          <MonthCalendar
            month={month}
            days={monthRes.data.days}
            current={cur.date}
            floor={floor}
            last={last}
            hrefFor={dayHref}
            monthHref={(m) => pageHref(p, keep, m)}
          />
          <Link
            href={pageHref(p, keep)}
            scroll={false}
            className="mt-2 inline-flex h-9 items-center text-sm font-semibold text-blue-700 hover:text-blue-800"
          >
            Close month view
          </Link>
        </section>
      ) : (
        <Link
          href={pageHref(p, keep, cur.date.slice(0, 7))}
          scroll={false}
          className="mt-2 inline-flex h-9 items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800"
        >
          <CalendarDays aria-hidden className="size-4" />
          See the whole month
        </Link>
      )}
    </div>
  );
}

/** "Outbound / Return" switch for a return trip. */
function LegSwitch({ p, view, places }: { p: Ready; view: FlightView; places: [string, string] }) {
  if (!p.returnDate) return null;
  const legs = [
    { leg: 'out' as const, label: `${places[0]} → ${places[1]}`, date: p.date },
    { leg: 'back' as const, label: `${places[1]} → ${places[0]}`, date: p.returnDate },
  ];
  return (
    <nav
      aria-label="Trip legs"
      className="mb-5 grid grid-cols-2 gap-2 sm:inline-grid sm:min-w-[28rem]"
    >
      {legs.map((l, i) => {
        const on = p.leg === l.leg;
        return (
          <Link
            key={l.leg}
            href={pageHref({ ...p, leg: l.leg }, { ...view, showAll: false })}
            scroll={false}
            aria-current={on ? 'true' : undefined}
            className={cn(
              'rounded-xl border px-4 py-2.5 transition-colors',
              on
                ? 'border-navy-900 bg-navy-900 text-white'
                : 'border-gray-200 bg-white text-gray-800 hover:border-gray-300',
            )}
          >
            <span className={cn('block text-xs', on ? 'text-white/70' : 'text-gray-500')}>
              {i === 0 ? 'Outbound' : 'Return'} · {formatTravelDate(l.date)}
            </span>
            <span className="block truncate font-semibold">{l.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

async function SearchBody({ searchParams }: { searchParams: SP }) {
  await io(); // dates are formatted relative to today
  const sp = await searchParams;
  const p = parseSearchParams(sp);
  const ready = Boolean(p.from && p.to && p.date && p.errors.length === 0);
  const cur = ready ? legOf(p as Ready) : null;
  const back = cur !== null && cur !== p;
  // Prices are slower (a live search): start them first and stream them in after the list.
  const fares = cur ? loadFares({ from: cur.from, to: cur.to, date: cur.date }) : null;
  const flights = cur ? await searchFlights({ from: cur.from, to: cur.to, date: cur.date }) : null;
  // The search form always shows the trip as entered, whichever leg is on screen.
  const originList = flights?.ok ? (back ? flights.data.to : flights.data.from) : null;
  const destList = flights?.ok ? (back ? flights.data.from : flights.data.to) : null;
  const fromPlace = p.from ? (originList ? placeOf(originList) : localPlace(p.from)) : null;
  const toPlace = p.to ? (destList ? placeOf(destList) : localPlace(p.to)) : null;
  const route =
    fromPlace && toPlace
      ? back
        ? `${toPlace.label} → ${fromPlace.label}`
        : `${fromPlace.label} → ${toPlace.label}`
      : '';
  const view = parseFlightView(sp);
  // A new route or date mounts fresh boundaries, so the old results never linger while the new
  // ones load (a boundary that is already showing would otherwise wait for the slow prices).
  const searchKey = `${cur?.from}|${cur?.to}|${cur?.date}`;

  return (
    <>
      <div className="border-b border-gray-100 bg-gray-50/60">
        <div className="container-page py-5 sm:py-6">
          {(() => {
            const card = (
              <SearchCard
                key={`${p.from}-${p.to}-${p.date}-${p.returnDate}-${p.seats}`}
                defaults={{
                  from: fromPlace,
                  to: toPlace,
                  date: p.date,
                  returnDate: p.returnDate,
                  seats: p.seats,
                  tolerance: p.tolerance,
                }}
              />
            );
            return ready && fromPlace && toPlace ? (
              <CollapsibleSearch
                title={`${fromPlace.label} → ${toPlace.label}`}
                detail={`${formatTravelDate(p.date!)}${p.returnDate ? ` – ${formatTravelDate(p.returnDate)}` : ''} · ${pluralize(p.seats, 'traveller')}`}
              >
                {card}
              </CollapsibleSearch>
            ) : (
              card
            );
          })()}
        </div>
      </div>
      <div className={cn(ready && 'bg-navy-50')}>
        <div className="container-page py-6 sm:py-10">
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
              <header className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:mb-6">
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-h2">
                    {route}
                  </h1>
                  <p className="mt-1 text-sm text-gray-600 sm:text-base">
                    {formatTravelDateLong(cur!.date)} · {pluralize(p.seats, 'traveller')}
                    {p.returnDate ? ` · ${back ? 'return' : 'outbound'} of a return trip` : ''}
                  </p>
                </div>
                {groupRoutes(cur!).length ? (
                  <a
                    href="#groups"
                    className="inline-flex items-center gap-2 rounded-full border border-sun-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-sun-900 hover:border-sun-300"
                  >
                    <Users aria-hidden className="size-4 text-sun-600" />
                    Fly together on this route
                  </a>
                ) : null}
              </header>
              {fromPlace && toPlace ? (
                <LegSwitch p={p as Ready} view={view} places={[fromPlace.label, toPlace.label]} />
              ) : null}
              <div className="mb-5 min-h-[4.75rem]">
                <Suspense key={searchKey} fallback={null}>
                  <Dates p={p as Ready} view={view} cal={calParam(sp.cal)} />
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
              {/* Search comes first; flying together is the extra on top, so it follows the list. */}
              <div id="groups" className="mt-12 scroll-mt-24 empty:hidden">
                <Suspense
                  key={`${searchKey}|${p.seats}|${p.tolerance}`}
                  fallback={<div aria-busy="true" className="h-20 rounded-2xl bg-gray-50" />}
                >
                  <Groups p={cur!} route={route} />
                </Suspense>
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
