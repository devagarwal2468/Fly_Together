import {
  flightKey,
  type FareOfferDto,
  type FareResponse,
  type FlightSearchResponse,
  type ItineraryDto,
} from '@ft/contracts';
import { AlertTriangle, Check, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Money } from '@/components/ui/money';
import { DisclosureMenu } from '@/components/ui/disclosure-menu';
import { cn } from '@/lib/cn';
import { formatTimeOfDay, formatTravelDateLong, moneyText } from '@/lib/format';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

export type FlightSort = 'best' | 'cheapest' | 'fastest' | 'earliest' | 'departure';
export interface FlightView {
  sort: FlightSort;
  /** 0 = direct only, otherwise at most 2 stops. */
  maxStops: 0 | 2;
  airline: string | null;
  showAll: boolean;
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

export function filterFlights(list: ItineraryDto[], v: FlightView): ItineraryDto[] {
  return list.filter(
    (i) => i.stops <= v.maxStops && (!v.airline || i.legs.every((l) => l.airline === v.airline)),
  );
}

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
  tags: ReactNode;
}

function AirlineMark({ codes }: { codes: string[] }) {
  const unique = [...new Set(codes)];
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-[11px] font-semibold tracking-wide text-blue-700 ring-1 ring-blue-100"
    >
      {unique.length > 1 ? `${unique[0]}+` : unique[0]}
    </span>
  );
}

function Shift({ n }: { n: number }) {
  return n > 0 ? <sup className="ml-0.5 text-xs font-medium text-warning-700">+{n}</sup> : null;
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
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 p-4 sm:grid-cols-[13rem_minmax(0,1fr)_6rem_1rem] sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        <AirlineMark codes={r.codes} />
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm leading-snug font-medium text-gray-900">
            {r.airlines.join(' + ')}
          </p>
          <p className="truncate text-xs text-gray-500">{r.flightNumbers.join(' · ')}</p>
        </div>
      </div>
      <div className="text-right sm:order-3">
        <PriceText price={price} known={pricesKnown} low={price != null && price === lowest} />
      </div>
      <div className="col-span-2 flex items-center gap-3 sm:order-2 sm:col-span-1 sm:gap-4">
        <div className="w-16 text-right">
          <p className="text-lg leading-tight font-semibold text-gray-900 tabular">
            {r.departTime}
            <Shift n={r.departShift} />
          </p>
          <p className="text-xs text-gray-500">{r.from}</p>
        </div>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-xs text-gray-500">{duration(r.durationMin)}</p>
          <div aria-hidden className="relative my-1.5 h-px bg-gray-300">
            {r.stopsAt.map((s, i) => (
              <span
                key={s + i}
                className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-400 ring-2 ring-white"
                style={{ left: `${((i + 1) / (r.stopsAt.length + 1)) * 100}%` }}
              />
            ))}
          </div>
          <p className={cn('truncate text-xs', r.stops ? 'text-gray-600' : 'text-success-700')}>
            {r.stops === 0
              ? 'Direct'
              : `${r.stops} stop${r.stops > 1 ? 's' : ''} · ${r.stopsAt.join(', ')}`}
          </p>
        </div>
        <div className="w-16">
          <p className="text-lg leading-tight font-semibold text-gray-900 tabular">
            {r.arriveTime}
            <Shift n={r.arriveShift} />
          </p>
          <p className="text-xs text-gray-500">{r.to}</p>
        </div>
      </div>
      <div className="hidden sm:order-4 sm:block">{trailing}</div>
      {r.tags ? (
        <div className="col-span-2 flex flex-wrap gap-1.5 sm:order-5 sm:col-span-4 sm:-mt-1.5 sm:pl-12">
          {r.tags}
        </div>
      ) : null}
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
  if (!known) return <span className="text-sm text-gray-300">—</span>;
  if (price === undefined || price === null)
    return <span className="text-xs text-gray-400">No price</span>;
  return (
    <span className="inline-flex flex-col items-end">
      <span
        className={cn(
          'text-base font-semibold tabular',
          low ? 'text-success-700' : 'text-gray-900',
        )}
      >
        {rupees(price)}
      </span>
      {low ? <span className="text-[11px] font-medium text-success-700">Lowest</span> : null}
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
    tags,
  };
  return (
    <details className="group rounded-2xl border border-gray-200 bg-white transition-[border-color,box-shadow] open:shadow-[0_6px_24px_rgb(14_21_36/0.07)] hover:border-gray-300">
      <summary className="cursor-pointer list-none">
        <RowMain
          r={row}
          price={offer?.price}
          pricesKnown={pricesKnown}
          lowest={lowest}
          trailing={
            <ChevronDown
              aria-hidden
              className="size-4 text-gray-400 transition-transform group-open:rotate-180"
            />
          }
        />
      </summary>
      <div className="border-t border-gray-100 px-4 py-4 sm:px-5 sm:pl-[4.25rem]">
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
                  <p
                    className={cn(
                      'mt-3 rounded-lg px-3 py-2 text-xs',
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
        {offer && timesDiffer(it, offer) ? (
          <p className="mt-4 rounded-lg bg-blue-50/70 px-3 py-2 text-xs text-gray-700">
            Google Flights lists{' '}
            {offer.legs.map((l) => `${l.flightNumber} ${l.departTime}–${l.arriveTime}`).join(', ')}.
            The DGCA timetable was filed in October; the airline&apos;s current time is more likely
            right.
          </p>
        ) : null}
        <p className="mt-4 text-xs text-gray-500">
          {formatTravelDateLong(first.departDate)} · {it.distanceKm.toLocaleString('en-IN')} km
          flown
        </p>
      </div>
    </details>
  );
}

function OfferRow({ o, date, lowest }: { o: FareOfferDto; date: string; lowest: number | null }) {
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
    tags: null,
  };
  return (
    <div className="rounded-2xl border border-gray-200 bg-white">
      <RowMain r={row} price={o.price} pricesKnown trailing={null} lowest={lowest} />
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
      <div className="col-span-2 sm:col-span-1">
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

function Segment({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={current ? 'true' : undefined}
      className={cn(
        'inline-flex h-8 items-center rounded-full px-3.5 text-sm whitespace-nowrap transition-colors',
        current
          ? 'bg-white font-medium text-gray-900 shadow-xs'
          : 'text-gray-600 hover:text-gray-900',
      )}
    >
      {children}
    </Link>
  );
}

function SegmentGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav
      aria-label={label}
      className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-gray-100 p-1 [scrollbar-width:none]"
    >
      {children}
    </nav>
  );
}

function AirlineMenu({
  airlines,
  current,
  hrefFor,
}: {
  airlines: FlightSearchResponse['summary']['airlines'];
  current: string | null;
  hrefFor: (v: Partial<FlightView>) => string;
}) {
  const name = airlines.find((a) => a.code === current)?.name;
  const items: { code: string | null; name: string; directPerWeek: number }[] = [
    { code: null, name: 'All airlines', directPerWeek: 0 },
    ...airlines,
  ];
  return (
    <DisclosureMenu className="relative">
      <summary
        className={cn(
          'inline-flex h-10 cursor-pointer list-none items-center gap-1.5 rounded-full border px-4 text-sm whitespace-nowrap',
          current
            ? 'border-blue-200 bg-blue-50 font-medium text-blue-800'
            : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
        )}
      >
        {name ?? 'All airlines'}
        <ChevronDown aria-hidden className="size-4 text-gray-400" />
      </summary>
      <ul className="absolute right-0 z-20 mt-2 w-60 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg">
        {items.map((a) => (
          <li key={a.code ?? 'all'}>
            <Link
              href={hrefFor({ airline: a.code })}
              scroll={false}
              aria-current={current === a.code ? 'true' : undefined}
              className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <span>{a.name}</span>
              {current === a.code ? (
                <Check aria-hidden className="size-4 text-blue-600" />
              ) : a.code ? (
                <span className="text-xs text-gray-400">{a.directPerWeek} a week</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </DisclosureMenu>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-gray-200 bg-white p-5">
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
  const filtered = sortFlights(filterFlights(data.itineraries, view), sort, prices);
  const shown = view.showAll ? filtered : filtered.slice(0, FIRST_PAGE);
  const scheduled = new Set(data.itineraries.map(itineraryKey));
  const extra = pricesKnown
    ? fares.offers
        .filter(
          (o) =>
            !scheduled.has(o.key) &&
            o.stops <= view.maxStops &&
            (!view.airline ||
              o.legs.every((l) => flightKey(l.flightNumber).startsWith(view.airline!))),
        )
        .sort(byPrice)
        .slice(0, 8)
    : [];
  // The cheapest tile leads to that flight: in the list (sorted by price) or among Google's extras.
  const cheapestOffer = pricesKnown
    ? [...fares.offers].filter((o) => o.price !== null).sort(byPrice)[0]
    : undefined;
  const cheapestHref = !cheapestOffer
    ? undefined
    : scheduled.has(cheapestOffer.key)
      ? hrefFor({ sort: 'cheapest' })
      : extra.some((o) => o.key === cheapestOffer.key)
        ? '#more-on-google'
        : undefined;
  const hasDirect = data.itineraries.some((i) => i.stops === 0);
  const hasStops = data.itineraries.some((i) => i.stops > 0);

  return (
    <section aria-labelledby="flights-title" className="space-y-5">
      <h2 id="flights-title" className="sr-only">
        Flights
      </h2>
      <FareTiles
        fares={fares}
        summary={summary}
        international={false}
        optionCount={0}
        cheapestHref={cheapestHref}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentGroup label="Sort flights">
          {SORTS.filter((s) => s.key !== 'cheapest' || pricesKnown).map((s) => (
            <Segment key={s.key} href={hrefFor({ sort: s.key })} current={sort === s.key}>
              {s.label}
            </Segment>
          ))}
        </SegmentGroup>
        <div className="flex items-center gap-2">
          {hasDirect && hasStops ? (
            <SegmentGroup label="Stops">
              <Segment href={hrefFor({ maxStops: 2 })} current={view.maxStops === 2}>
                Any stops
              </Segment>
              <Segment href={hrefFor({ maxStops: 0 })} current={view.maxStops === 0}>
                Direct only
              </Segment>
            </SegmentGroup>
          ) : null}
          {summary.airlines.length > 1 ? (
            <AirlineMenu airlines={summary.airlines} current={view.airline} hrefFor={hrefFor} />
          ) : null}
        </div>
      </div>

      <p role="status" className="text-sm text-gray-600">
        {summary.directThatDay > 0
          ? `${summary.directThatDay} direct ${summary.directThatDay === 1 ? 'flight' : 'flights'} this day`
          : 'No direct flight this day'}
        {summary.directPerWeek > 0 ? ` · ${summary.directPerWeek} a week` : ''}
        {summary.airlines.length
          ? ` (${summary.airlines.map((a) => `${a.name} ${a.directPerWeek}`).join(', ')})`
          : ''}
        {` · ${summary.distanceKm.toLocaleString('en-IN')} km`}
      </p>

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
              <Itinerary
                it={it}
                date={data.date}
                offer={offerByKey.get(itineraryKey(it))}
                pricesKnown={pricesKnown}
                lowest={lowestPrice(fares)}
              />
            </li>
          ))}
        </ul>
      )}
      {!view.showAll && filtered.length > FIRST_PAGE ? (
        <Link
          href={hrefFor({ showAll: true })}
          scroll={false}
          className="block rounded-2xl border border-gray-200 py-3 text-center text-sm font-medium text-gray-700 hover:border-gray-300"
        >
          Show all {filtered.length} options
        </Link>
      ) : null}

      {extra.length ? (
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
        <PriceFootnote fares={fares} />
        <Footnote>
          Timetable: {source.name}, {source.season} (published{' '}
          {formatTravelDateLong(source.publishedDate)}). Airlines change times; confirm with the
          airline before you book. Connections allow at least 75 min on the same airline and 3 h
          when you change airline.
        </Footnote>
      </div>
    </section>
  );
}
