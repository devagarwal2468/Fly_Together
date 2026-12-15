import type { FlightSearchResponse, ItineraryDto } from '@ft/contracts';
import { AlertTriangle, ChevronDown, Info } from 'lucide-react';
import Link from 'next/link';
import { Money } from '@/components/ui/money';
import { cn } from '@/lib/cn';
import { formatTravelDateLong } from '@/lib/format';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

export type FlightSort = 'best' | 'fastest' | 'earliest' | 'departure';
export interface FlightView {
  sort: FlightSort;
  /** 0 = direct only, otherwise at most 2 stops. */
  maxStops: 0 | 2;
  airline: string | null;
  showAll: boolean;
}

const SORTS: { key: FlightSort; label: string }[] = [
  { key: 'best', label: 'Best' },
  { key: 'fastest', label: 'Fastest' },
  { key: 'earliest', label: 'Earliest arrival' },
  { key: 'departure', label: 'Departure time' },
];
const FIRST_PAGE = 12;

export function parseFlightView(sp: Record<string, string | string[] | undefined>): FlightView {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const sort = one(sp.sort);
  const airline = one(sp.airline);
  return {
    sort: SORTS.some((s) => s.key === sort) ? (sort as FlightSort) : 'best',
    maxStops: one(sp.stops) === '0' ? 0 : 2,
    airline: airline && /^[A-Z0-9]{2}$/.test(airline) ? airline : null,
    showAll: one(sp.all) === '1',
  };
}

export function duration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

const arrival = (i: ItineraryDto) => {
  const l = i.legs[i.legs.length - 1]!;
  return `${l.arriveDate} ${l.arriveTime}`;
};
const departure = (i: ItineraryDto) => `${i.legs[0]!.departDate} ${i.legs[0]!.departTime}`;

/** The service returns itineraries in "best" order; the other orders are plain re-sorts. */
export function sortFlights(list: ItineraryDto[], sort: FlightSort): ItineraryDto[] {
  if (sort === 'best') return list;
  const by: Record<Exclude<FlightSort, 'best'>, (a: ItineraryDto, b: ItineraryDto) => number> = {
    fastest: (a, b) => a.durationMin - b.durationMin || departure(a).localeCompare(departure(b)),
    earliest: (a, b) => arrival(a).localeCompare(arrival(b)) || a.durationMin - b.durationMin,
    departure: (a, b) => departure(a).localeCompare(departure(b)) || a.durationMin - b.durationMin,
  };
  return [...list].sort(by[sort]);
}

export function filterFlights(list: ItineraryDto[], v: FlightView): ItineraryDto[] {
  return list.filter(
    (i) => i.stops <= v.maxStops && (!v.airline || i.legs.every((l) => l.airline === v.airline)),
  );
}

const TAG_LABEL = { best: 'Best', fastest: 'Fastest', earliest: 'Earliest' } as const;

function Itinerary({ it, date }: { it: ItineraryDto; date: string }) {
  const first = it.legs[0]!;
  const last = it.legs[it.legs.length - 1]!;
  const airlines = [...new Set(it.legs.map((l) => l.airlineName))];
  const dayShift = Math.round((Date.parse(last.arriveDate) - Date.parse(date)) / 86_400_000);
  const startShift = Math.round((Date.parse(first.departDate) - Date.parse(date)) / 86_400_000);
  return (
    <details className="group rounded-xl border border-gray-200 bg-white transition-shadow open:shadow-md hover:border-gray-300">
      <summary className="flex cursor-pointer flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
        <div className="flex min-w-0 items-start justify-between gap-3 sm:w-48 sm:shrink-0 sm:flex-col sm:justify-start sm:gap-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-gray-900">{airlines.join(' + ')}</p>
            <p className="truncate text-xs text-gray-500">
              {it.legs.map((l) => l.flightNumber).join(' · ')}
            </p>
          </div>
          {it.tags.length || it.selfTransfer ? (
            <div className="flex shrink-0 flex-wrap gap-1.5">
              {it.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
                >
                  {TAG_LABEL[t]}
                </span>
              ))}
              {it.selfTransfer ? (
                <span className="rounded-full bg-warning-50 px-2 py-0.5 text-xs font-medium text-warning-800">
                  Self-transfer
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex flex-1 items-center gap-3 sm:gap-5">
          <div className="w-14 text-right">
            <p className="text-lg font-semibold text-gray-900 tabular">{first.departTime}</p>
            <p className="text-xs text-gray-500">
              {first.from}
              {startShift > 0 ? ` · +${startShift}d` : ''}
            </p>
          </div>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-xs text-gray-500">{duration(it.durationMin)}</p>
            <div aria-hidden className="relative my-1 h-px bg-gray-300">
              {it.connections.map((c, i) => (
                <span
                  key={c.airport + i}
                  className="absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-gray-400"
                  style={{ left: `${((i + 1) / (it.connections.length + 1)) * 100}%` }}
                />
              ))}
            </div>
            <p className={cn('truncate text-xs', it.stops ? 'text-gray-600' : 'text-success-700')}>
              {it.stops === 0
                ? 'Direct'
                : `${it.stops} stop${it.stops > 1 ? 's' : ''} · ${it.connections.map((c) => c.airport).join(', ')}`}
            </p>
          </div>
          <div className="w-16">
            <p className="text-lg font-semibold text-gray-900 tabular">
              {last.arriveTime}
              {dayShift > 0 ? (
                <sup className="ml-0.5 text-xs font-medium text-warning-700">+{dayShift}</sup>
              ) : null}
            </p>
            <p className="text-xs text-gray-500">{last.to}</p>
          </div>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180"
          />
        </div>
      </summary>
      <div className="border-t border-gray-100 px-4 py-4 sm:px-5">
        <ol className="space-y-3">
          {it.legs.map((l, i) => {
            const c = it.connections[i];
            return (
              <li key={l.flightNumber + l.departDate + i}>
                <div className="grid grid-cols-[4.5rem_1fr] gap-3 text-sm">
                  <div className="text-gray-900 tabular">
                    <p>{l.departTime}</p>
                    <p className="mt-3">{l.arriveTime}</p>
                  </div>
                  <div className="border-l border-gray-200 pl-3">
                    <p className="text-gray-900">{l.from}</p>
                    <p className="my-1 text-xs text-gray-500">
                      {l.airlineName} {l.flightNumber} · {duration(l.durationMin)}
                      {l.aircraft ? ` · ${l.aircraft}` : ''}
                    </p>
                    <p className="text-gray-900">{l.to}</p>
                  </div>
                </div>
                {c ? (
                  <p
                    className={cn(
                      'mt-3 ml-[5.25rem] rounded-lg px-3 py-2 text-xs',
                      c.kind === 'self-transfer'
                        ? 'bg-warning-50 text-warning-900'
                        : 'bg-gray-50 text-gray-600',
                    )}
                  >
                    {c.kind === 'through'
                      ? `Same flight continues from ${c.city} after ${duration(c.waitMin)}.`
                      : c.kind === 'same-airline'
                        ? `Change planes in ${c.city} · ${duration(c.waitMin)}. Same airline.`
                        : `Change airline in ${c.city} · ${duration(c.waitMin)}. Separate tickets: collect bags and check in again; a missed connection is not covered.`}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-xs text-gray-500">
          {formatTravelDateLong(first.departDate)} · {it.distanceKm.toLocaleString('en-IN')} km
          flown
        </p>
      </div>
    </details>
  );
}

function ViewLink({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={current ? 'true' : undefined}
      className={cn(
        'inline-flex h-8 items-center rounded-full px-3 text-sm whitespace-nowrap transition-colors',
        current
          ? 'bg-gray-900 text-white'
          : 'border border-gray-200 bg-white text-gray-700 hover:border-gray-300',
      )}
    >
      {children}
    </Link>
  );
}

export function FlightResults({
  data,
  view,
  hrefFor,
}: {
  data: FlightSearchResponse;
  view: FlightView;
  /** Builds the URL of this page with a changed view. */
  hrefFor: (v: Partial<FlightView>) => string;
}) {
  const { summary, source } = data;
  if (data.coverage === 'international') {
    return (
      <Notice title="International schedules are coming">
        We have every airport, but flight timetables only for flights within India so far (from
        DGCA). We will add international flights once a schedule data source is connected.
      </Notice>
    );
  }
  if (data.coverage === 'outside-dates') {
    return (
      <Notice title="No timetable for this date yet">
        The published schedule ({source.season}) covers {formatTravelDateLong(source.coversFrom)} to{' '}
        {formatTravelDateLong(source.coversTo)}. Pick a date in that range.
      </Notice>
    );
  }
  const filtered = sortFlights(filterFlights(data.itineraries, view), view.sort);
  const shown = view.showAll ? filtered : filtered.slice(0, FIRST_PAGE);
  const stopOptions =
    data.itineraries.some((i) => i.stops > 0) && data.itineraries.some((i) => i.stops === 0);
  return (
    <section aria-labelledby="flights-title" className="space-y-4">
      <div>
        <h2 id="flights-title" className="text-lg font-semibold text-gray-900">
          Flights
        </h2>
        <p role="status" className="mt-1 text-sm text-gray-600">
          {summary.directThatDay > 0
            ? `${summary.directThatDay} direct ${summary.directThatDay === 1 ? 'flight' : 'flights'} this day`
            : 'No direct flight this day'}
          {summary.directPerWeek > 0 ? ` · ${summary.directPerWeek} a week` : ''}
          {summary.airlines.length
            ? ` (${summary.airlines.map((a) => `${a.name} ${a.directPerWeek}`).join(', ')})`
            : ''}
          {` · ${summary.distanceKm.toLocaleString('en-IN')} km`}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {SORTS.map((s) => (
          <ViewLink key={s.key} href={hrefFor({ sort: s.key })} current={view.sort === s.key}>
            {s.label}
          </ViewLink>
        ))}
        <span aria-hidden className="mx-1 h-5 w-px bg-gray-200" />
        {stopOptions ? (
          <ViewLink
            href={hrefFor({ maxStops: view.maxStops === 0 ? 2 : 0 })}
            current={view.maxStops === 0}
          >
            Direct only
          </ViewLink>
        ) : null}
        {summary.airlines.length > 1
          ? summary.airlines.map((a) => (
              <ViewLink
                key={a.code}
                href={hrefFor({ airline: view.airline === a.code ? null : a.code })}
                current={view.airline === a.code}
              >
                {a.name}
              </ViewLink>
            ))
          : null}
      </div>

      <PriceNote />

      {shown.length === 0 ? (
        <Notice title="No flights match">
          {data.itineraries.length
            ? 'Clear a filter to see more.'
            : 'No scheduled flights connect these airports on this day within 2 stops and 24 hours.'}
        </Notice>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((it) => (
            <li key={it.id}>
              <Itinerary it={it} date={data.date} />
            </li>
          ))}
        </ul>
      )}
      {!view.showAll && filtered.length > FIRST_PAGE ? (
        <Link
          href={hrefFor({ showAll: true })}
          scroll={false}
          className="block rounded-xl border border-gray-200 py-3 text-center text-sm font-medium text-gray-700 hover:border-gray-300"
        >
          Show all {filtered.length} options
        </Link>
      ) : null}

      <p className="text-xs leading-relaxed text-gray-500">
        Timetable: {source.name}, {source.season} (published{' '}
        {formatTravelDateLong(source.publishedDate)}). Airlines change times; confirm with the
        airline before you book. Connections allow at least 75 min on the same airline and 3 h when
        you change airline.
      </p>
    </section>
  );
}

function PriceNote() {
  return (
    <div className="flex gap-3 rounded-xl bg-blue-50/70 px-4 py-3 text-sm text-gray-700">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-blue-600" />
      <p>
        <span className="font-medium text-gray-900">Fares are not shown yet.</span> No live fare
        source is connected, and we don&apos;t guess prices. A group gets a real quote from the
        airline; our fee is <Money amount={PLATFORM_FEE_PER_SEAT_PAISE} size="inline" /> per seat.
      </p>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-gray-200 bg-white p-5">
      <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-gray-400" />
      <div>
        <p className="font-medium text-gray-900">{title}</p>
        <p className="mt-1 text-sm text-gray-600">{children}</p>
      </div>
    </div>
  );
}
