import {
  flightKey,
  type FareOfferDto,
  type FareResponse,
  type FlightSearchResponse,
  type ItineraryDto,
} from '@ft/contracts';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Minus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Money } from '@/components/ui/money';
import { DisclosureMenu } from '@/components/ui/disclosure-menu';
import { cn } from '@/lib/cn';
import { formatTimeOfDay, formatTravelDateLong, moneyText } from '@/lib/format';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

export type FlightSort = 'best' | 'cheapest' | 'fastest' | 'earliest' | 'departure';
/** Parts of the day, by local clock time: 00–06, 06–12, 12–18, 18–24. */
export type TimeSlot = 'early' | 'morning' | 'afternoon' | 'evening';
export const TIME_SLOTS: { key: TimeSlot; label: string; range: string; from: number }[] = [
  { key: 'early', label: 'Early morning', range: '00:00–05:59', from: 0 },
  { key: 'morning', label: 'Morning', range: '06:00–11:59', from: 6 },
  { key: 'afternoon', label: 'Afternoon', range: '12:00–17:59', from: 12 },
  { key: 'evening', label: 'Evening', range: '18:00–23:59', from: 18 },
];
export interface FlightView {
  sort: FlightSort;
  /** 0 = direct only, 1 = at most one stop, otherwise at most 2 stops. */
  maxStops: 0 | 1 | 2;
  /** Only flights where every leg is one of these airlines; empty = all. */
  airlines: string[];
  /** Departure and arrival parts of the day; empty = any time. */
  dep: TimeSlot[];
  arr: TimeSlot[];
  /** Longest wait allowed at any stop, in minutes; null = any. Direct flights always pass. */
  maxLayover: LayoverCap | null;
  showAll: boolean;
}

/** Layover caps the filter offers (minutes). */
export const LAYOVER_CAPS = [120, 240] as const;
export type LayoverCap = (typeof LAYOVER_CAPS)[number];

/** Minutes between two local "YYYY-MM-DD" + "HH:MM" times at the same airport. */
function minutesBetween(d1: string, t1: string, d2: string, t2: string): number {
  return Math.round((Date.parse(`${d2}T${t2}:00Z`) - Date.parse(`${d1}T${t1}:00Z`)) / 60_000);
}

/** A wait between two flights on one journey. */
export interface Layover {
  airport: string;
  /** City name when known (timetable journeys), else the airport code. */
  city: string;
  min: number;
  /** The same flight continues: passengers usually stay on board. */
  through?: boolean;
}

/**
 * Layovers of a journey. Timetable journeys carry them; Google's offers only carry legs, so the
 * wait is worked out from one leg's arrival to the next one's departure (both local times at the
 * same airport, so time zones cancel out).
 */
export function layoversOf(
  j:
    | Pick<ItineraryDto, 'connections'>
    | {
        legs: Pick<
          FareOfferDto['legs'][number],
          'from' | 'departDate' | 'departTime' | 'arriveDate' | 'arriveTime'
        >[];
      },
): Layover[] {
  if ('connections' in j)
    return j.connections.map((c) => ({
      airport: c.airport,
      city: c.city,
      min: c.waitMin,
      ...(c.kind === 'through' ? { through: true } : {}),
    }));
  return j.legs.slice(1).map((l, i) => {
    const prev = j.legs[i]!;
    return {
      airport: l.from,
      city: l.from,
      min: minutesBetween(prev.arriveDate, prev.arriveTime, l.departDate, l.departTime),
    };
  });
}

/** The longest wait on a journey (0 when direct). */
export const longestLayover = (ls: readonly Layover[]) => Math.max(0, ...ls.map((l) => l.min));

/** "1h 30m in DEL" / "1h 30m in DEL, 55m in BOM". */
export function layoverText(ls: readonly Layover[]): string {
  return ls.map((l) => `${duration(l.min)} in ${l.airport}`).join(', ');
}

/** Under an hour is tight; over six hours is a long wait. Same flight continuing is neither. */
export function layoverNote(min: number): 'short' | 'long' | null {
  return min < 60 ? 'short' : min > 360 ? 'long' : null;
}

/** "HH:MM" to its part of the day. */
export function slotOf(time: string): TimeSlot {
  const h = Number(time.slice(0, 2));
  return h < 6 ? 'early' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

const SORTS: { key: FlightSort; label: string }[] = [
  { key: 'best', label: 'Best' },
  { key: 'cheapest', label: 'Cheapest' },
  { key: 'fastest', label: 'Fastest' },
  { key: 'earliest', label: 'Earliest arrival' },
  { key: 'departure', label: 'Departure time' },
];
const FIRST_PAGE = 12;

export function parseFlightView(sp: Record<string, string | string[] | undefined>): FlightView {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const sort = one(sp.sort);
  const list = (v: string | string[] | undefined) =>
    [...new Set((one(v) ?? '').split(',').map((x) => x.trim()))].filter(Boolean);
  const slots = (v: string | string[] | undefined) =>
    list(v).filter((x): x is TimeSlot => TIME_SLOTS.some((t) => t.key === x));
  const stops = one(sp.stops);
  const lay = Number(one(sp.lay));
  return {
    sort: SORTS.some((s) => s.key === sort) ? (sort as FlightSort) : 'best',
    maxStops: stops === '0' ? 0 : stops === '1' ? 1 : 2,
    airlines: list(sp.airline)
      .map((a) => a.toUpperCase())
      .filter((a) => /^[A-Z0-9]{2}$/.test(a))
      .slice(0, 12),
    dep: slots(sp.dep),
    arr: slots(sp.arr),
    maxLayover: LAYOVER_CAPS.find((c) => c === lay) ?? null,
    showAll: one(sp.all) === '1',
  };
}

/** Google Flights search for a route and day (the same source as our live prices). */
export function googleFlightsUrl(from: string, to: string, date: string): string {
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(
    `Flights from ${from} to ${to} on ${date} one way`,
  )}`;
}

export function duration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

const rupees = (n: number) => moneyText(n * 100, { round: true });

const arrival = (i: ItineraryDto) => {
  const l = i.legs[i.legs.length - 1]!;
  return `${l.arriveDate} ${l.arriveTime}`;
};
const departure = (i: ItineraryDto) => `${i.legs[0]!.departDate} ${i.legs[0]!.departTime}`;

/** "6E374+AI3317": the flights of an itinerary, in the form fare offers are keyed by. */
export const itineraryKey = (i: { legs: { flightNumber: string }[] }) =>
  i.legs.map((l) => flightKey(l.flightNumber)).join('+');

/** Price per itinerary key, from a fare answer (only priced offers). */
/** The lowest known price in the answer, or null. */
export function lowestPrice(fares: FareResponse | null): number | null {
  if (fares?.status !== 'ok') return null;
  const all = fares.offers.flatMap((o) => (o.price === null ? [] : [o.price]));
  return all.length ? Math.min(...all) : null;
}

export function priceIndex(fares: FareResponse | null): Map<string, number> {
  const m = new Map<string, number>();
  if (fares?.status === 'ok')
    for (const o of fares.offers) if (o.price !== null && !m.has(o.key)) m.set(o.key, o.price);
  return m;
}

/**
 * The service returns itineraries in "best" order; the other orders are plain re-sorts.
 * Cheapest puts flights without a known price last.
 */
export function sortFlights(
  list: ItineraryDto[],
  sort: FlightSort,
  prices: Map<string, number> = new Map(),
): ItineraryDto[] {
  if (sort === 'best') return list;
  const price = (i: ItineraryDto) => prices.get(itineraryKey(i)) ?? Number.POSITIVE_INFINITY;
  const by: Record<Exclude<FlightSort, 'best'>, (a: ItineraryDto, b: ItineraryDto) => number> = {
    cheapest: (a, b) => price(a) - price(b) || departure(a).localeCompare(departure(b)),
    fastest: (a, b) => a.durationMin - b.durationMin || departure(a).localeCompare(departure(b)),
    earliest: (a, b) => arrival(a).localeCompare(arrival(b)) || a.durationMin - b.durationMin,
    departure: (a, b) => departure(a).localeCompare(departure(b)) || a.durationMin - b.durationMin,
  };
  return [...list].sort(by[sort]);
}

/** Which filters to apply; leaving one out lets the filter panel count what it would add. */
type FilterPart = 'stops' | 'airlines' | 'dep' | 'arr' | 'lay';

export function matches(i: ItineraryDto, v: FlightView, skip?: FilterPart): boolean {
  const last = i.legs[i.legs.length - 1]!;
  return (
    (skip === 'stops' || i.stops <= v.maxStops) &&
    (skip === 'airlines' ||
      v.airlines.length === 0 ||
      i.legs.every((l) => v.airlines.includes(l.airline))) &&
    (skip === 'dep' || v.dep.length === 0 || v.dep.includes(slotOf(i.legs[0]!.departTime))) &&
    (skip === 'arr' || v.arr.length === 0 || v.arr.includes(slotOf(last.arriveTime))) &&
    (skip === 'lay' || v.maxLayover === null || longestLayover(layoversOf(i)) <= v.maxLayover)
  );
}

export function filterFlights(list: ItineraryDto[], v: FlightView): ItineraryDto[] {
  return list.filter((i) => matches(i, v));
}

/** Count and lowest known price of the flights an option would show (other filters kept). */
export function optionStats(
  list: readonly ItineraryDto[],
  v: FlightView,
  part: FilterPart,
  test: (i: ItineraryDto) => boolean,
  prices: Map<string, number>,
): { count: number; lowest: number | null } {
  let count = 0;
  let lowest: number | null = null;
  for (const i of list) {
    if (!matches(i, v, part) || !test(i)) continue;
    count += 1;
    const p = prices.get(itineraryKey(i));
    if (p !== undefined && (lowest === null || p < lowest)) lowest = p;
  }
  return { count, lowest };
}

/** True when any filter narrows the list. */
export const isFiltered = (v: FlightView) =>
  v.maxStops < 2 ||
  v.airlines.length > 0 ||
  v.dep.length > 0 ||
  v.arr.length > 0 ||
  v.maxLayover !== null;

export function timesDiffer(it: ItineraryDto, offer: FareOfferDto): boolean {
  return it.legs.some((l, i) => {
    const o = offer.legs[i];
    return !o || o.departTime !== l.departTime || o.arriveTime !== l.arriveTime;
  });
}

const TAG_LABEL = { best: 'Best', fastest: 'Fastest', earliest: 'Earliest' } as const;
const byPrice = (a: FareOfferDto, b: FareOfferDto) =>
  (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);

/* One flight row. Scheduled and Google Flights rows share the same columns, so they line up. */

interface RowData {
  airlines: string[];
  codes: string[];
  flightNumbers: string[];
  from: string;
  to: string;
  departTime: string;
  departShift: number;
  arriveTime: string;
  arriveShift: number;
  durationMin: number;
  stops: number;
  stopsAt: string[];
  layovers: Layover[];
  /** A direct flight that probably lands on the way (see FlightLegDto.mayStop). */
  mayStop?: boolean;
  tags: ReactNode;
}

/**
 * A tint per airline so rows are easy to tell apart at a glance. Our own palette, not the airlines'
 * logos or exact brand colours.
 */
const AIRLINE_TONE: Record<string, string> = {
  '6E': 'bg-navy-800 text-white',
  AI: 'bg-danger-600 text-white',
  IX: 'bg-sun-600 text-white',
  QP: 'bg-sun-500 text-white',
  SG: 'bg-danger-500 text-white',
  '9I': 'bg-blue-700 text-white',
  S5: 'bg-blue-600 text-white',
};

function AirlineMark({ codes }: { codes: string[] }) {
  const unique = [...new Set(codes)];
  return (
    <span aria-hidden className="relative flex shrink-0">
      {unique.slice(0, 2).map((c, i) => (
        <span
          key={c}
          className={cn(
            'grid size-9 place-items-center rounded-lg text-[11px] font-bold tracking-wide ring-2 ring-white',
            AIRLINE_TONE[c] ?? 'bg-gray-700 text-white',
            i === 1 && '-ml-3 mt-2.5 size-7 text-[10px]',
          )}
        >
          {c}
        </span>
      ))}
    </span>
  );
}

function Shift({ n }: { n: number }) {
  return n > 0 ? <sup className="ml-0.5 text-xs font-medium text-warning-700">+{n}</sup> : null;
}

/** The look of a button inside a row's <summary> (the whole row is the real control). */
function DetailsCue({ label = 'Select' }: { label?: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors group-hover:bg-blue-700 group-open:bg-blue-50 group-open:text-blue-800 group-open:shadow-none group-open:group-hover:bg-blue-100"
    >
      <span className="group-open:hidden">{label}</span>
      <span className="hidden group-open:inline">Hide</span>
      <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
    </span>
  );
}

function RowMain({
  r,
  price,
  pricesKnown,
  trailing,
  lowest,
}: {
  r: RowData;
  price: number | null | undefined;
  pricesKnown: boolean;
  trailing: ReactNode;
  lowest: number | null;
}) {
  // Container queries: the row lays itself out by its own width (the list is narrower when the
  // filter column is showing), not by the window's.
  return (
    <div className="@container">
      <div className="flex flex-col @[40rem]:flex-row">
        <div className="min-w-0 flex-1 px-4 pt-3.5 pb-3 @[40rem]:px-5 @[40rem]:py-4">
          {r.tags ? <div className="mb-2.5 flex flex-wrap gap-1.5">{r.tags}</div> : null}
          <div className="grid grid-cols-1 items-center gap-3 @[30rem]:grid-cols-[10.5rem_minmax(0,1fr)] @[30rem]:gap-5">
            <div className="flex min-w-0 items-center gap-3">
              <AirlineMark codes={r.codes} />
              <div className="min-w-0">
                <p className="line-clamp-2 text-sm leading-snug font-medium text-gray-900">
                  {r.airlines.join(' + ')}
                </p>
                <p className="truncate text-xs text-gray-500">{r.flightNumbers.join(' · ')}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 @[34rem]:gap-4">
              <div className="w-16 text-right">
                <p className="text-xl leading-tight font-semibold text-gray-900 tabular">
                  {r.departTime}
                  <Shift n={r.departShift} />
                </p>
                <p className="text-xs font-medium text-gray-500">{r.from}</p>
              </div>
              <div className="min-w-0 flex-1 text-center">
                <p className="text-xs text-gray-500 tabular">{duration(r.durationMin)}</p>
                <div aria-hidden className="relative my-1.5 h-0.5 rounded-full bg-gray-300">
                  {r.stopsAt.map((s, i) => (
                    <span
                      key={s + i}
                      className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-danger-500 ring-2 ring-white"
                      style={{ left: `${((i + 1) / (r.stopsAt.length + 1)) * 100}%` }}
                    />
                  ))}
                  <span className="absolute top-1/2 right-0 size-1.5 -translate-y-1/2 rounded-full bg-gray-400" />
                </div>
                <p
                  className={cn(
                    'truncate text-xs',
                    r.stops
                      ? 'text-gray-600'
                      : r.mayStop
                        ? 'text-warning-700'
                        : 'font-medium text-gray-800',
                  )}
                  title={
                    r.mayStop
                      ? 'Same flight number, but slow for the distance: it probably lands on the way'
                      : r.stops
                        ? `Layover ${layoverText(r.layovers)}`
                        : undefined
                  }
                >
                  {r.stops === 0 ? (
                    r.mayStop ? (
                      'Direct · may stop'
                    ) : (
                      'Direct'
                    )
                  ) : (
                    <>
                      <span className="font-medium text-danger-600">
                        {`${r.stops} stop${r.stops > 1 ? 's' : ''}`}
                      </span>
                      {` · ${r.stopsAt.join(', ')}`}
                    </>
                  )}
                </p>
                {r.stops ? (
                  <p className="truncate text-xs text-gray-500 tabular">
                    <span className="sr-only">Layover </span>
                    {r.layovers.map((l, i) => {
                      const note = l.through ? null : layoverNote(l.min);
                      return (
                        <span key={l.airport + i}>
                          {i ? ', ' : ''}
                          <span
                            className={cn(
                              note === 'short' && 'font-medium text-warning-700',
                              note === 'long' && 'text-warning-700',
                            )}
                          >
                            {duration(l.min)}
                          </span>{' '}
                          wait{r.layovers.length > 1 ? ` in ${l.airport}` : ''}
                        </span>
                      );
                    })}
                  </p>
                ) : null}
              </div>
              <div className="w-16">
                <p className="text-xl leading-tight font-semibold text-gray-900 tabular">
                  {r.arriveTime}
                  <Shift n={r.arriveShift} />
                </p>
                <p className="text-xs font-medium text-gray-500">{r.to}</p>
              </div>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-dashed border-gray-200 px-4 py-3 @[40rem]:w-44 @[40rem]:shrink-0 @[40rem]:flex-col @[40rem]:items-stretch @[40rem]:justify-center @[40rem]:gap-2.5 @[40rem]:border-t-0 @[40rem]:border-l @[40rem]:px-4 @[40rem]:py-4">
          <PriceText price={price} known={pricesKnown} low={price != null && price === lowest} />
          {trailing}
        </div>
      </div>
    </div>
  );
}

function PriceText({
  price,
  known,
  low,
}: {
  price: number | null | undefined;
  known: boolean;
  low: boolean;
}) {
  if (!known)
    return (
      <span className="flex flex-col @[40rem]:items-center">
        <span aria-hidden className="h-5 w-20 animate-pulse rounded bg-gray-100" />
        <span className="mt-1 text-xs text-gray-400">Checking price</span>
      </span>
    );
  if (price === undefined || price === null)
    return (
      <span className="flex flex-col @[40rem]:items-center">
        <span className="text-sm font-medium text-gray-500">No price</span>
        <span className="text-xs text-gray-400">Not found on Google</span>
      </span>
    );
  return (
    <span className="flex flex-col @[40rem]:items-center">
      {low ? (
        <span className="mb-0.5 w-fit rounded-full bg-success-50 px-2 py-px text-[11px] font-semibold text-success-700">
          Lowest
        </span>
      ) : null}
      <span
        className={cn(
          'text-xl leading-tight font-bold tabular',
          low ? 'text-success-700' : 'text-gray-900',
        )}
      >
        {rupees(price)}
      </span>
      <span className="text-xs text-gray-500">per person</span>
    </span>
  );
}

function Tag({ tone = 'blue', children }: { tone?: 'blue' | 'warning'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium',
        tone === 'blue' ? 'bg-blue-50 text-blue-700' : 'bg-warning-50 text-warning-800',
      )}
    >
      {children}
    </span>
  );
}

function Itinerary({
  it,
  date,
  offer,
  pricesKnown,
  lowest,
}: {
  it: ItineraryDto;
  date: string;
  offer: FareOfferDto | undefined;
  pricesKnown: boolean;
  lowest: number | null;
}) {
  const first = it.legs[0]!;
  const last = it.legs[it.legs.length - 1]!;
  const tags =
    it.tags.length || it.selfTransfer ? (
      <>
        {it.tags.map((t) => (
          <Tag key={t}>{TAG_LABEL[t]}</Tag>
        ))}
        {it.selfTransfer ? <Tag tone="warning">Self-transfer</Tag> : null}
      </>
    ) : null;
  const row: RowData = {
    airlines: [...new Set(it.legs.map((l) => l.airlineName))],
    codes: it.legs.map((l) => l.airline),
    flightNumbers: it.legs.map((l) => l.flightNumber),
    from: first.from,
    to: last.to,
    departTime: first.departTime,
    departShift: dayDiff(first.departDate, date),
    arriveTime: last.arriveTime,
    arriveShift: dayDiff(last.arriveDate, date),
    durationMin: it.durationMin,
    stops: it.stops,
    stopsAt: it.connections.map((c) => c.airport),
    layovers: layoversOf(it),
    mayStop: it.legs.some((l) => l.mayStop),
    tags,
  };
  return (
    <details className="group overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(14_21_36/0.06),0_0_0_1px_rgb(14_21_36/0.06)] transition-shadow open:shadow-[0_10px_30px_rgb(14_21_36/0.10),0_0_0_1px_rgb(37_99_235/0.35)] hover:shadow-[0_6px_20px_rgb(14_21_36/0.09),0_0_0_1px_rgb(14_21_36/0.08)]">
      <summary className="cursor-pointer list-none">
        <RowMain
          r={row}
          price={offer?.price}
          pricesKnown={pricesKnown}
          lowest={lowest}
          trailing={<DetailsCue label={offer?.price != null ? 'Select' : 'Details'} />}
        />
      </summary>
      <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-4 sm:px-5 sm:pl-[4.25rem]">
        <ol className="space-y-3">
          {it.legs.map((l, i) => {
            const c = it.connections[i];
            return (
              <li key={l.flightNumber + l.departDate + i}>
                <div className="grid grid-cols-[3.5rem_1fr] gap-3 text-sm">
                  <div className="text-gray-900 tabular">
                    <p>{l.departTime}</p>
                    <p className="mt-6">{l.arriveTime}</p>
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
                  <LayoverBlock city={c.city} airport={c.airport} min={c.waitMin} kind={c.kind} />
                ) : null}
              </li>
            );
          })}
        </ol>
        {offer && timesDiffer(it, offer) ? (
          <p className="mt-4 rounded-lg bg-blue-50/70 px-3 py-2 text-xs text-gray-700">
            Google Flights lists{' '}
            {offer.legs.map((l) => `${l.flightNumber} ${l.departTime}–${l.arriveTime}`).join(', ')}.
            The DGCA timetable was filed in October; the airline&apos;s current time is more likely
            right.
          </p>
        ) : null}
        {it.connections.length ? <JourneyBreakdown it={it} /> : null}
        <p className="mt-4 text-xs text-gray-500">
          {formatTravelDateLong(first.departDate)} · {it.distanceKm.toLocaleString('en-IN')} km
          flown
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5 border-t border-gray-200 pt-4">
          <Link
            href={`/groups/new?${new URLSearchParams({ from: first.from, to: last.to, date: first.departDate }).toString()}`}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            <Users aria-hidden className="size-4" />
            Fly together on this flight
          </Link>
          <a
            href={googleFlightsUrl(first.from, last.to, first.departDate)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 transition-colors hover:border-gray-400"
          >
            Check fare on Google Flights
            <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </details>
  );
}

/** The wait between two flights, with what the traveller has to do there. */
export function LayoverBlock({
  city,
  airport,
  min,
  kind,
}: {
  city: string;
  airport: string;
  min: number;
  kind: 'through' | 'same-airline' | 'self-transfer';
}) {
  const note = kind === 'through' ? null : layoverNote(min);
  return (
    <div
      className={cn(
        'mt-3 flex items-start gap-2.5 rounded-lg px-3 py-2 text-xs',
        kind === 'self-transfer' ? 'bg-warning-50 text-warning-900' : 'bg-gray-50 text-gray-600',
      )}
    >
      <Clock aria-hidden className="mt-px size-3.5 shrink-0" />
      <div>
        <p className="text-gray-900">
          <span className="font-semibold tabular">{duration(min)}</span> layover in {city} (
          {airport})
          {note === 'short' ? (
            <span className="ml-1.5 font-medium text-warning-700">· Short connection</span>
          ) : note === 'long' ? (
            <span className="ml-1.5 font-medium text-warning-700">· Long wait</span>
          ) : null}
        </p>
        <p className="mt-0.5">
          {kind === 'through'
            ? 'The same flight continues; you usually stay on board.'
            : kind === 'same-airline'
              ? 'Change planes, same airline. Booked as one ticket, bags usually go through.'
              : 'Change airline. Separate tickets: collect bags and check in again; a missed connection is not covered.'}
        </p>
      </div>
    </div>
  );
}

/** "4h 35m in all: 3h 05m flying, 1h 30m waiting." */
export function JourneyBreakdown({
  it,
}: {
  it: Pick<ItineraryDto, 'durationMin' | 'connections'>;
}) {
  const waiting = it.connections.reduce((t, c) => t + c.waitMin, 0);
  return (
    <p className="mt-4 text-xs text-gray-700">
      <span className="font-semibold text-gray-900">{duration(it.durationMin)}</span> in all:{' '}
      {duration(it.durationMin - waiting)} flying, {duration(waiting)} waiting.
    </p>
  );
}

function OfferRow({
  o,
  date,
  lowest,
  googleOnly = false,
}: {
  o: FareOfferDto;
  date: string;
  lowest: number | null;
  /** Mark a flight Google sells that is not in the DGCA timetable (in a mixed list). */
  googleOnly?: boolean;
}) {
  const first = o.legs[0]!;
  const last = o.legs[o.legs.length - 1]!;
  const row: RowData = {
    airlines: [...new Set(o.legs.map((l) => l.airline).filter(Boolean))],
    codes: o.legs.map((l) => l.flightNumber.slice(0, 2)),
    flightNumbers: o.legs.map((l) => l.flightNumber),
    from: first.from,
    to: last.to,
    departTime: first.departTime,
    departShift: dayDiff(first.departDate, date),
    arriveTime: last.arriveTime,
    arriveShift: dayDiff(last.arriveDate, date),
    durationMin: o.durationMin,
    stops: o.stops,
    stopsAt: o.legs.slice(1).map((l) => l.from),
    layovers: layoversOf(o),
    tags: googleOnly ? <Tag>On Google Flights, not in the DGCA timetable</Tag> : null,
  };
  return (
    <div className="rounded-2xl bg-white shadow-[0_1px_2px_rgb(14_21_36/0.06),0_0_0_1px_rgb(14_21_36/0.06)]">
      <RowMain
        r={row}
        price={o.price}
        pricesKnown
        lowest={lowest}
        trailing={
          <a
            href={googleFlightsUrl(first.from, last.to, first.departDate)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 transition-colors hover:border-gray-400"
          >
            On Google
            <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        }
      />
    </div>
  );
}

function OfferList({
  offers,
  date,
  lowest,
}: {
  offers: FareOfferDto[];
  date: string;
  lowest: number | null;
}) {
  return (
    <ul className="space-y-2.5">
      {offers.map((o) => (
        <li key={o.key}>
          <OfferRow o={o} date={date} lowest={lowest} />
        </li>
      ))}
    </ul>
  );
}

/* Summary tiles, controls, notes. */

function Tile({
  label,
  value,
  note,
  loading = false,
  tone = 'plain',
  href,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  loading?: boolean;
  tone?: 'plain' | 'good';
  /** Where the tile leads (the cheapest flight), if anywhere. */
  href?: string;
}) {
  const good = tone === 'good' && !loading;
  const Box = href ? Link : 'div';
  return (
    <Box
      href={href!}
      className={cn(
        'block min-w-0 rounded-2xl border px-4 py-3.5',
        good ? 'border-success-100 bg-success-50' : 'border-gray-200 bg-white',
        href && 'transition-colors hover:border-success-300',
      )}
    >
      <p className={cn('text-xs font-medium', good ? 'text-success-700' : 'text-gray-500')}>
        {label}
      </p>
      {loading ? (
        <div aria-hidden className="mt-2 mb-1 h-6 w-24 animate-pulse rounded-md bg-gray-100" />
      ) : (
        <p
          className={cn(
            'mt-1 truncate text-lg font-semibold tabular sm:text-xl',
            good ? 'text-success-800' : 'text-gray-900',
          )}
        >
          {value}
        </p>
      )}
      {note ? <p className="mt-0.5 truncate text-xs text-gray-500">{note}</p> : null}
    </Box>
  );
}

/** 23500 → "23.5k", 62000 → "62k". */
export function thousands(rupeeAmount: number): string {
  return `${Number((rupeeAmount / 1000).toFixed(1))}k`;
}

function FareTiles({
  fares,
  summary,
  international,
  optionCount,
  cheapestHref,
}: {
  fares: FareResponse | null;
  summary: FlightSearchResponse['summary'];
  international: boolean;
  optionCount: number;
  cheapestHref?: string;
}) {
  const ok = fares?.status === 'ok';
  const i = ok ? fares.insights : null;
  const cheapest = ok
    ? [...fares.offers].filter((o) => o.price !== null).sort(byPrice)[0]
    : undefined;
  const lowest = i?.lowest ?? cheapest?.price ?? null;
  const unavailable =
    fares?.status === 'limit-reached'
      ? 'Paused today'
      : fares?.status === 'unavailable'
        ? "Didn't load"
        : fares?.status === 'not-connected'
          ? 'Not connected'
          : '—';
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      <Tile
        label="Cheapest"
        loading={fares === null}
        tone={lowest !== null ? 'good' : 'plain'}
        href={cheapest ? cheapestHref : undefined}
        value={lowest !== null ? rupees(lowest) : unavailable}
        note={
          cheapest
            ? `${cheapest.legs.map((l) => l.flightNumber).join(' + ')} · ${cheapest.legs[0]!.departTime}`
            : 'One adult, one way'
        }
      />
      <Tile
        label="Usual price"
        loading={fares === null}
        value={
          i?.typicalLow && i.typicalHigh ? (
            i.typicalHigh >= 10_000 ? (
              <>
                {/* Phones: a short form so the range fits ("₹23.5k–62k"). */}
                <span className="sm:hidden">
                  ₹{thousands(i.typicalLow)}–{thousands(i.typicalHigh)}
                </span>
                <span className="max-sm:hidden">
                  {`${rupees(i.typicalLow)}–${rupees(i.typicalHigh).replace('₹', '')}`}
                </span>
              </>
            ) : (
              `${rupees(i.typicalLow)}–${rupees(i.typicalHigh).replace('₹', '')}`
            )
          ) : (
            '—'
          )
        }
        note={i?.level ? `Prices are ${i.level} now` : 'On this route'}
      />
      {/* Phones: the date strip already shows the direct count, so this tile would repeat it. */}
      <div className={cn('col-span-2 sm:col-span-1', !international && 'max-sm:hidden')}>
        {international ? (
          <Tile label="Options" value={optionCount} note="On Google Flights" />
        ) : (
          <Tile
            label="Direct flights"
            value={`${summary.directThatDay} this day`}
            note={`${summary.directPerWeek} a week${
              summary.airlines.length ? ` · ${summary.airlines.map((a) => a.name).join(', ')}` : ''
            }`}
          />
        )}
      </div>
    </div>
  );
}

/**
 * One line on how today's prices compare with usual, from the price source's own label. The
 * cheapest price itself is on the Cheapest tab, so it is not repeated here.
 */
export function PriceInsight({ fares }: { fares: FareResponse | null }) {
  const i = fares?.status === 'ok' ? fares.insights : null;
  const range =
    i?.typicalLow && i.typicalHigh
      ? `${rupees(i.typicalLow)}–${rupees(i.typicalHigh).replace('₹', '')}`
      : null;
  if (!i || (!i.level && !range)) return null;
  const level = i.level?.toLowerCase() ?? null;
  const Icon = level === 'low' ? TrendingDown : level === 'high' ? TrendingUp : Minus;
  return (
    <p className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5 text-sm text-gray-700 shadow-[0_0_0_1px_rgb(14_21_36/0.06)]">
      <span
        aria-hidden
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-full',
          level === 'low'
            ? 'bg-success-50 text-success-700'
            : level === 'high'
              ? 'bg-warning-50 text-warning-800'
              : 'bg-blue-50 text-blue-700',
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        {level ? (
          <>
            Prices are <span className="font-semibold text-gray-900">{level}</span> for this day.
          </>
        ) : null}
        {range ? (
          <>
            {' '}
            Usually <span className="font-medium text-gray-900 tabular">{range}</span>.
          </>
        ) : null}
      </span>
    </p>
  );
}

function Footnote({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-gray-500">{children}</p>;
}

function PriceFootnote({ fares }: { fares: FareResponse | null }) {
  const fee = (
    <>
      Our fee is <Money amount={PLATFORM_FEE_PER_SEAT_PAISE} size="inline" /> per seat.
    </>
  );
  if (fares === null) return <Footnote>Checking today&apos;s prices… {fee}</Footnote>;
  switch (fares.status) {
    case 'ok':
      return (
        <Footnote>
          Prices from Google Flights at{' '}
          {fares.retrievedAt ? formatTimeOfDay(fares.retrievedAt) : ''} IST · one adult, economy,
          one way. They change often; a group fare comes from the airline&apos;s quote. {fee}
        </Footnote>
      );
    case 'limit-reached':
      return (
        <Footnote>
          <span className="font-medium text-gray-700">Live prices are paused for today.</span> We
          protect our free price searches; try again tomorrow. {fee}
        </Footnote>
      );
    case 'unavailable':
      return (
        <Footnote>
          <span className="font-medium text-gray-700">Prices didn&apos;t load.</span> Reload in a
          minute; we never guess prices. {fee}
        </Footnote>
      );
    default:
      return (
        <Footnote>
          <span className="font-medium text-gray-700">Fares are not shown yet.</span> No live fare
          source is connected, and we don&apos;t guess prices. {fee}
        </Footnote>
      );
  }
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-white shadow-[0_1px_2px_rgb(14_21_36/0.06),0_0_0_1px_rgb(14_21_36/0.06)] p-5">
      <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-gray-400" />
      <div>
        <p className="font-medium text-gray-900">{title}</p>
        <p className="mt-1 text-sm text-gray-600">{children}</p>
      </div>
    </div>
  );
}

export function FlightResults({
  data,
  view,
  hrefFor,
  fares,
}: {
  data: FlightSearchResponse;
  view: FlightView;
  /** Builds the URL of this page with a changed view. */
  hrefFor: (v: Partial<FlightView>) => string;
  /** Live prices; null while they are still loading. */
  fares: FareResponse | null;
}) {
  const { summary, source } = data;
  const pricesKnown = fares?.status === 'ok';

  if (data.coverage === 'international') {
    const offers = pricesKnown ? [...fares.offers].sort(byPrice) : [];
    return (
      <section aria-labelledby="flights-title" className="space-y-5">
        <h2 id="flights-title" className="sr-only">
          Flights
        </h2>
        <FareTiles fares={fares} summary={summary} international optionCount={offers.length} />
        {offers.length ? (
          <>
            <p role="status" className="text-sm text-gray-600">
              {offers.length} options on Google Flights, cheapest first ·{' '}
              {summary.distanceKm.toLocaleString('en-IN')} km
            </p>
            <OfferList offers={offers} date={data.date} lowest={lowestPrice(fares)} />
          </>
        ) : (
          <Notice title="International flights need live data">
            We have every airport, but our own timetable covers flights within India (DGCA). Flights
            abroad come from Google Flights, which is{' '}
            {fares === null ? 'still loading' : 'not available right now'}.
          </Notice>
        )}
        <div className="border-t border-gray-100 pt-4">
          <PriceFootnote fares={fares} />
        </div>
      </section>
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

  const prices = priceIndex(fares);
  const offerByKey = new Map((pricesKnown ? fares.offers : []).map((o) => [o.key, o]));
  const sort = view.sort === 'cheapest' && !pricesKnown ? 'best' : view.sort;
  const filteredUnsorted = filterFlights(data.itineraries, view);
  const filtered = sortFlights(filteredUnsorted, sort, prices);
  const activeCount =
    (view.maxStops < 2 ? 1 : 0) +
    view.airlines.length +
    view.dep.length +
    view.arr.length +
    (view.maxLayover !== null ? 1 : 0);
  const scheduled = new Set(data.itineraries.map(itineraryKey));
  const extra = pricesKnown
    ? fares.offers
        .filter(
          (o) =>
            !scheduled.has(o.key) &&
            o.stops <= view.maxStops &&
            (view.airlines.length === 0 ||
              o.legs.every((l) =>
                view.airlines.some((a) => flightKey(l.flightNumber).startsWith(a)),
              )) &&
            (view.dep.length === 0 || view.dep.includes(slotOf(o.legs[0]!.departTime))) &&
            (view.arr.length === 0 ||
              view.arr.includes(slotOf(o.legs[o.legs.length - 1]!.arriveTime))) &&
            (view.maxLayover === null || longestLayover(layoversOf(o)) <= view.maxLayover),
        )
        .sort(byPrice)
        .slice(0, 8)
    : [];
  // "Cheapest" ranks the timetable flights and Google's extra flights together, so the cheapest
  // flight anywhere on the page comes first (the tile, the tab and the list agree).
  type Row = { kind: 'it'; it: ItineraryDto } | { kind: 'offer'; o: FareOfferDto };
  const mixed = sort === 'cheapest' && pricesKnown;
  const priceOfRow = (r: Row) =>
    (r.kind === 'it' ? prices.get(itineraryKey(r.it)) : r.o.price) ?? Number.POSITIVE_INFINITY;
  const rows: Row[] = mixed
    ? [
        ...filtered.map((it): Row => ({ kind: 'it', it })),
        ...extra.map((o): Row => ({ kind: 'offer', o })),
      ].sort((a, b) => priceOfRow(a) - priceOfRow(b))
    : filtered.map((it): Row => ({ kind: 'it', it }));
  const shownRows = view.showAll ? rows : rows.slice(0, FIRST_PAGE);

  return (
    <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <aside
        aria-label="Filters"
        className="hidden rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgb(14_21_36/0.06),0_0_0_1px_rgb(14_21_36/0.06)] lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"
      >
        <FilterPanel data={data} view={view} prices={prices} hrefFor={hrefFor} />
      </aside>
      <section aria-labelledby="flights-title" className="min-w-0 space-y-5">
        <h2 id="flights-title" className="sr-only">
          Flights
        </h2>
        <SortTabs
          list={filteredUnsorted}
          extra={extra}
          prices={prices}
          sort={sort}
          pricesKnown={pricesKnown}
          hrefFor={hrefFor}
        />
        <PriceInsight fares={fares} />

        <DisclosureMenu className="lg:hidden">
          <summary className="inline-flex h-10 cursor-pointer list-none items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-800 hover:border-gray-300">
            <SlidersHorizontal aria-hidden className="size-4" />
            Filters
            {activeCount ? (
              <span className="grid size-5 place-items-center rounded-full bg-blue-600 text-xs text-white">
                {activeCount}
              </span>
            ) : null}
            <ChevronDown aria-hidden className="size-4 text-gray-400" />
          </summary>
          <div className="mt-3 rounded-2xl bg-white shadow-[0_1px_2px_rgb(14_21_36/0.06),0_0_0_1px_rgb(14_21_36/0.06)] p-4">
            <FilterPanel data={data} view={view} prices={prices} hrefFor={hrefFor} />
          </div>
        </DisclosureMenu>

        {shownRows.length === 0 ? (
          <Notice title="No flights match">
            {data.itineraries.length
              ? 'Clear a filter to see more.'
              : 'No scheduled flights connect these airports on this day within 2 stops and 24 hours.'}
          </Notice>
        ) : (
          <ul className="space-y-2.5">
            {shownRows.map((r) =>
              r.kind === 'it' ? (
                <li key={r.it.id}>
                  <Itinerary
                    it={r.it}
                    date={data.date}
                    offer={offerByKey.get(itineraryKey(r.it))}
                    pricesKnown={pricesKnown}
                    lowest={lowestPrice(fares)}
                  />
                </li>
              ) : (
                <li key={`g-${r.o.key}`}>
                  <OfferRow o={r.o} date={data.date} lowest={lowestPrice(fares)} googleOnly />
                </li>
              ),
            )}
          </ul>
        )}
        {!view.showAll && rows.length > FIRST_PAGE ? (
          <Link
            href={hrefFor({ showAll: true })}
            scroll={false}
            className="block rounded-2xl border border-gray-200 py-3 text-center text-sm font-medium text-gray-700 hover:border-gray-300"
          >
            Show all {rows.length} options
          </Link>
        ) : null}

        {extra.length && !mixed ? (
          <section
            id="more-on-google"
            aria-labelledby="more-title"
            className="scroll-mt-24 space-y-3 pt-3"
          >
            <div>
              <h3 id="more-title" className="font-semibold text-gray-900">
                More on Google Flights
              </h3>
              <p className="text-sm text-gray-600">
                Sold today but not in the DGCA timetable (new flights, or connections we don&apos;t
                build).
              </p>
            </div>
            <OfferList offers={extra} date={data.date} lowest={lowestPrice(fares)} />
          </section>
        ) : null}

        <div className="space-y-1.5 border-t border-gray-100 pt-4">
          <p role="status" className="text-xs leading-relaxed text-gray-500">
            {summary.directThatDay > 0
              ? `${summary.directThatDay} direct ${summary.directThatDay === 1 ? 'flight' : 'flights'} this day`
              : 'No direct flight this day'}
            {summary.directPerWeek > 0 ? ` · ${summary.directPerWeek} a week` : ''}
            {summary.airlines.length
              ? ` (${summary.airlines.map((a) => `${a.name} ${a.directPerWeek}`).join(', ')})`
              : ''}
            {` · ${summary.distanceKm.toLocaleString('en-IN')} km`}
          </p>
          <PriceFootnote fares={fares} />
          <Footnote>
            Timetable: {source.name}, {source.season} (published{' '}
            {formatTravelDateLong(source.publishedDate)}). Airlines change times; confirm with the
            airline before you book. Connections allow at least 75 min on the same airline and 3 h
            when you change airline.
          </Footnote>
        </div>
      </section>
    </div>
  );
}

const toggle = <T,>(list: readonly T[], x: T): T[] =>
  list.includes(x) ? list.filter((y) => y !== x) : [...list, x];

/**
 * Best, Cheapest and Fastest as tabs that show what each would give you (price and time of its
 * top flight), so the choice is visible before the click. Two rarer orders sit beside them.
 */
function SortTabs({
  list,
  extra,
  prices,
  sort,
  pricesKnown,
  hrefFor,
}: {
  list: ItineraryDto[];
  /** Google-only flights, ranked together with the timetable for "Cheapest". */
  extra: FareOfferDto[];
  prices: Map<string, number>;
  sort: FlightSort;
  pricesKnown: boolean;
  hrefFor: (v: Partial<FlightView>) => string;
}) {
  const tabs = (['best', 'cheapest', 'fastest'] as const).filter(
    (k) => k !== 'cheapest' || pricesKnown,
  );
  return (
    <div className="space-y-2">
      <nav
        aria-label="Sort flights"
        className={cn(
          'grid overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(14_21_36/0.06),0_0_0_1px_rgb(14_21_36/0.06)]',
          tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {tabs.map((k, n) => {
          let top: { durationMin: number } | undefined = sortFlights(list, k, prices)[0];
          let price = top ? prices.get(itineraryKey(top as ItineraryDto)) : undefined;
          const cheaperExtra = extra.find((o) => o.price !== null);
          if (
            k === 'cheapest' &&
            cheaperExtra?.price != null &&
            (price === undefined || cheaperExtra.price < price)
          ) {
            top = cheaperExtra;
            price = cheaperExtra.price;
          }
          const on = sort === k;
          return (
            <Link
              key={k}
              href={hrefFor({ sort: k })}
              scroll={false}
              aria-current={on ? 'true' : undefined}
              className={cn(
                'relative px-3 py-3 transition-colors sm:px-4',
                n > 0 && 'border-l border-gray-100',
                on ? 'bg-blue-50/70' : 'hover:bg-gray-50',
              )}
            >
              {on ? (
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600" />
              ) : null}
              <span
                className={cn(
                  'block text-sm font-semibold',
                  on ? 'text-blue-800' : 'text-gray-900',
                )}
              >
                {k === 'best' ? 'Best' : k === 'cheapest' ? 'Cheapest' : 'Fastest'}
              </span>
              <span className="mt-0.5 block text-sm text-gray-600 tabular sm:truncate">
                {top ? (
                  <>
                    {price !== undefined ? (
                      <span
                        className={cn(
                          'block font-semibold sm:inline',
                          k === 'cheapest' ? 'text-success-700' : 'text-gray-900',
                        )}
                      >
                        {rupees(price)}
                      </span>
                    ) : null}
                    {price !== undefined ? <span className="hidden sm:inline"> · </span> : ''}
                    {duration(top.durationMin)}
                  </>
                ) : (
                  '—'
                )}
              </span>
            </Link>
          );
        })}
      </nav>
      <p className="flex flex-wrap items-center gap-2 text-sm text-gray-500">
        <span className="mr-1">Also sort by</span>
        {(['earliest', 'departure'] as const).map((k) => (
          <Link
            key={k}
            href={hrefFor({ sort: k })}
            scroll={false}
            aria-current={sort === k ? 'true' : undefined}
            className={cn(
              'inline-flex h-9 items-center rounded-full border px-3.5 font-medium transition-colors',
              sort === k
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
            )}
          >
            {k === 'earliest' ? 'Earliest arrival' : 'Departure time'}
          </Link>
        ))}
      </p>
    </div>
  );
}

/** Stops, departure and arrival times and airlines, each option with its count and lowest price. */
export function FilterPanel({
  data,
  view,
  prices,
  hrefFor,
}: {
  data: FlightSearchResponse;
  view: FlightView;
  prices: Map<string, number>;
  hrefFor: (v: Partial<FlightView>) => string;
}) {
  const all = data.itineraries;
  // One kind of number per list: prices when we have any, otherwise flight counts. Mixing
  // "₹4,054" with a bare "3" in the same column reads as a price of 3.
  const priceMode = all.some((i) => prices.has(itineraryKey(i)));
  const stopOptions = [
    { n: 0 as const, label: 'Direct' },
    { n: 1 as const, label: 'Up to 1 stop' },
    { n: 2 as const, label: 'Any' },
  ].map((o) => ({ ...o, ...optionStats(all, view, 'stops', (i) => i.stops <= o.n, prices) }));
  const layoverOptions = [
    ...LAYOVER_CAPS.map((cap) => ({ cap, label: `Up to ${cap / 60}h wait` })),
    { cap: null, label: 'Any' },
  ].map((o) => ({
    ...o,
    ...optionStats(
      all,
      view,
      'lay',
      (i) => o.cap === null || longestLayover(layoversOf(i)) <= o.cap,
      prices,
    ),
  }));
  const anyConnecting = all.some((i) => i.stops > 0) && view.maxStops > 0;
  const airlineCodes = [...new Set(all.flatMap((i) => i.legs.map((l) => l.airline)))];
  const names = new Map(all.flatMap((i) => i.legs.map((l) => [l.airline, l.airlineName] as const)));
  const airlines = airlineCodes
    .map((code) => ({
      code,
      name: names.get(code) ?? code,
      ...optionStats(all, view, 'airlines', (i) => i.legs.every((l) => l.airline === code), prices),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const slotStats = (part: 'dep' | 'arr') =>
    TIME_SLOTS.map((t) => ({
      ...t,
      ...optionStats(
        all,
        view,
        part,
        (i) =>
          slotOf(part === 'dep' ? i.legs[0]!.departTime : i.legs[i.legs.length - 1]!.arriveTime) ===
          t.key,
        prices,
      ),
    }));

  return (
    <div className="space-y-6 text-sm">
      <div className="flex items-center justify-between">
        <p className="text-base font-semibold text-gray-900">Filters</p>
        {isFiltered(view) ? (
          <Link
            href={hrefFor({ maxStops: 2, airlines: [], dep: [], arr: [], maxLayover: null })}
            scroll={false}
            className="font-medium text-blue-700 hover:text-blue-800"
          >
            Clear all
          </Link>
        ) : null}
      </div>

      <FilterGroup title="Stops">
        <ul className="space-y-1">
          {stopOptions.map((o) => (
            <li key={o.n}>
              <Link
                href={hrefFor({ maxStops: o.n })}
                scroll={false}
                aria-current={view.maxStops === o.n ? 'true' : undefined}
                className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50"
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-4 shrink-0 place-items-center rounded-full border',
                    view.maxStops === o.n ? 'border-blue-600' : 'border-gray-300',
                  )}
                >
                  {view.maxStops === o.n ? (
                    <span className="size-2 rounded-full bg-blue-600" />
                  ) : null}
                </span>
                <span className={cn('flex-1', o.count ? 'text-gray-800' : 'text-gray-400')}>
                  {o.label}
                </span>
                <OptionMeta count={o.count} lowest={o.lowest} priceMode={priceMode} />
              </Link>
            </li>
          ))}
        </ul>
      </FilterGroup>

      {anyConnecting ? (
        <FilterGroup title="Layover">
          <ul className="space-y-1">
            {layoverOptions.map((o) => {
              const on = view.maxLayover === o.cap;
              return (
                <li key={o.label}>
                  <Link
                    href={hrefFor({ maxLayover: o.cap })}
                    scroll={false}
                    aria-current={on ? 'true' : undefined}
                    className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-full border',
                        on ? 'border-blue-600' : 'border-gray-300',
                      )}
                    >
                      {on ? <span className="size-2 rounded-full bg-blue-600" /> : null}
                    </span>
                    <span className={cn('flex-1', o.count ? 'text-gray-800' : 'text-gray-400')}>
                      {o.label}
                    </span>
                    <OptionMeta count={o.count} lowest={o.lowest} priceMode={priceMode} />
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-gray-500">
            Longest wait at any stop. Direct flights always show.
          </p>
        </FilterGroup>
      ) : null}

      {(['dep', 'arr'] as const).map((part) => (
        <FilterGroup
          key={part}
          title={
            part === 'dep'
              ? 'Departure from ' + (data.from[0]?.city ?? '')
              : 'Arrival in ' + (data.to[0]?.city ?? '')
          }
        >
          <div className="grid grid-cols-2 gap-2">
            {slotStats(part).map((t) => {
              const on = view[part].includes(t.key);
              return (
                <Link
                  key={t.key}
                  href={hrefFor({ [part]: toggle(view[part], t.key) })}
                  scroll={false}
                  aria-pressed={on}
                  aria-disabled={!t.count && !on ? true : undefined}
                  className={cn(
                    'rounded-xl border px-2.5 py-2 transition-colors',
                    on
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : t.count
                        ? 'border-gray-200 hover:border-gray-300'
                        : 'pointer-events-none border-gray-100 text-gray-400',
                  )}
                >
                  <span className="block text-xs font-semibold">{t.label}</span>
                  <span className="block text-xs text-gray-500 tabular">{t.range}</span>
                  <span className="mt-0.5 block text-xs tabular">
                    {`${t.count} ${t.count === 1 ? 'flight' : 'flights'}`}
                    {priceMode && t.lowest !== null ? (
                      <span className="font-medium text-gray-800"> · {rupees(t.lowest)}</span>
                    ) : null}
                  </span>
                </Link>
              );
            })}
          </div>
        </FilterGroup>
      ))}

      {airlines.length > 1 ? (
        <FilterGroup title="Airlines">
          <ul className="space-y-1">
            {airlines.map((a) => {
              const on = view.airlines.includes(a.code);
              return (
                <li key={a.code}>
                  <Link
                    href={hrefFor({ airlines: toggle(view.airlines, a.code) })}
                    scroll={false}
                    aria-pressed={on}
                    className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-[5px] border',
                        on ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300',
                      )}
                    >
                      {on ? <Check className="size-3" /> : null}
                    </span>
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate',
                        a.count ? 'text-gray-800' : 'text-gray-400',
                      )}
                    >
                      {a.name}
                    </span>
                    <OptionMeta count={a.count} lowest={a.lowest} priceMode={priceMode} />
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-gray-500">
            Only trips where every flight is on the airlines ticked.
          </p>
        </FilterGroup>
      ) : null}
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-gray-100 pt-5 first:border-0 first:pt-0">
      <h3 className="mb-2.5 text-xs font-semibold tracking-wide text-gray-500 uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function OptionMeta({
  count,
  lowest,
  priceMode,
}: {
  count: number;
  lowest: number | null;
  priceMode: boolean;
}) {
  if (!priceMode) {
    return (
      <span className="shrink-0 text-xs text-gray-500 tabular">
        {count}
        <span className="sr-only"> {count === 1 ? 'flight' : 'flights'}</span>
      </span>
    );
  }
  return (
    <span className="shrink-0 text-xs text-gray-500 tabular">
      {lowest !== null ? (
        rupees(lowest)
      ) : (
        <>
          <span aria-hidden>—</span>
          <span className="sr-only">no price yet</span>
        </>
      )}
    </span>
  );
}
