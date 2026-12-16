import type { ExploreDestinationDto, ExploreResponse } from '@ft/contracts';
import { Clock3, Globe2, Plane, Search } from 'lucide-react';
import Link from 'next/link';
import { duration } from '@/components/flights/flight-results';
import { DestinationPhoto } from '@/components/ui/destination-photo';
import { cn } from '@/lib/cn';
import { formatTravelDate, moneyText, pluralize } from '@/lib/format';

export type ExploreSort = 'popular' | 'fastest' | 'price';

export interface ExploreView {
  sort: ExploreSort;
  directOnly: boolean;
  /** Only this state ("Kerala"), for "anywhere". */
  state: string | null;
  /** Show every place, not just the first page. */
  showAll: boolean;
}

/** Places shown before "Show all". */
export const EXPLORE_PAGE = 24;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseExploreView(sp: Record<string, string | string[] | undefined>): ExploreView {
  const sort = one(sp.sort);
  const state = one(sp.state)?.trim();
  return {
    sort: sort === 'fastest' || sort === 'price' ? sort : 'popular',
    directOnly: one(sp.direct) === '1',
    state: state && state.length <= 60 ? state : null,
    showAll: one(sp.all) === '1',
  };
}

const SORTS: { key: ExploreSort; label: string }[] = [
  { key: 'popular', label: 'Most flights' },
  { key: 'fastest', label: 'Fastest' },
  { key: 'price', label: 'Lowest price' },
];

/** Sorts and filters the destinations for the view (pure, tested). */
export function arrange(
  list: readonly ExploreDestinationDto[],
  v: ExploreView,
): ExploreDestinationDto[] {
  let out = list.filter((d) => !v.state || d.regionName === v.state);
  if (v.directOnly) out = out.filter((d) => (d.schedule?.directThatDay ?? 0) > 0);
  const big = Number.MAX_SAFE_INTEGER;
  if (v.sort === 'fastest') {
    out = [...out].sort(
      (a, b) => (a.schedule?.fastestMin ?? big) - (b.schedule?.fastestMin ?? big),
    );
  } else if (v.sort === 'price') {
    // Places with a checked price first, cheapest first; the rest keep the popular order.
    out = [...out].sort((a, b) => (a.price?.lowest ?? big) - (b.price?.lowest ?? big));
  }
  return out;
}

/** Top states in the answer, for the "anywhere" filter chips. */
export function topStates(list: readonly ExploreDestinationDto[], n = 10): string[] {
  const count = new Map<string, number>();
  for (const d of list) {
    if (d.country !== 'IN' || !d.regionName || !d.schedule) continue;
    count.set(d.regionName, (count.get(d.regionName) ?? 0) + (d.schedule.directPerWeek || 1));
  }
  return [...count]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([s]) => s);
}

export function ExploreResults({
  data,
  view,
  hrefFor,
  searchHref,
}: {
  data: ExploreResponse;
  view: ExploreView;
  hrefFor: (v: Partial<ExploreView>) => string;
  searchHref: (d: ExploreDestinationDto) => string;
}) {
  const india = data.destinations.filter((d) => d.schedule !== null || d.country === 'IN');
  const abroad = data.destinations.filter((d) => d.schedule === null && d.country !== 'IN');
  const arranged = arrange(india, view);
  const shown = view.showAll ? arranged : arranged.slice(0, EXPLORE_PAGE);
  const states = data.area.kind === 'anywhere' ? topStates(india) : [];
  const priced = data.destinations.filter((d) => d.price).length;
  const outside = data.date < data.source.coversFrom || data.date > data.source.coversTo;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Sort destinations"
          className="inline-flex w-full rounded-xl border border-gray-200 bg-white p-1 sm:w-auto"
        >
          {/* "Lowest price" only helps when at least one place has a checked price. */}
          {SORTS.filter((s) => s.key !== 'price' || priced > 0 || view.sort === 'price').map(
            (s) => (
              <Link
                key={s.key}
                href={hrefFor({ sort: s.key })}
                scroll={false}
                aria-current={view.sort === s.key ? 'true' : undefined}
                className={cn(
                  'flex-1 rounded-lg px-4 py-2 text-center text-sm font-semibold whitespace-nowrap transition-colors sm:flex-none',
                  view.sort === s.key
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
                )}
              >
                {s.label}
              </Link>
            ),
          )}
        </div>
        <Link
          href={hrefFor({ directOnly: !view.directOnly })}
          scroll={false}
          aria-pressed={view.directOnly}
          className={cn(
            'inline-flex items-center gap-2 self-start rounded-full border px-4 py-2 text-sm font-semibold transition-colors lg:self-auto',
            view.directOnly
              ? 'border-blue-600 bg-blue-50 text-blue-800'
              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
          )}
        >
          <span
            aria-hidden
            className={cn(
              'grid size-4 place-items-center rounded-[5px] border text-[10px] leading-none',
              view.directOnly ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300',
            )}
          >
            {view.directOnly ? '✓' : ''}
          </span>
          Direct flights only
        </Link>
      </div>

      {states.length > 1 ? (
        <nav aria-label="Filter by state" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex gap-2 pb-1">
            <li>
              <Chip href={hrefFor({ state: null })} on={!view.state}>
                All of India
              </Chip>
            </li>
            {states.map((s) => (
              <li key={s}>
                <Chip href={hrefFor({ state: s })} on={view.state === s}>
                  {s}
                </Chip>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {outside ? (
        <p className="rounded-xl bg-sun-50 px-4 py-3 text-sm text-sun-900 ring-1 ring-sun-100">
          The published schedule ({data.source.season}) covers{' '}
          {formatTravelDate(data.source.coversFrom)} to {formatTravelDate(data.source.coversTo)}.
          Pick a date in that range to see flights.
        </p>
      ) : null}

      <section aria-labelledby="explore-india">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="explore-india" className="text-lg font-semibold text-gray-900">
            {data.area.kind === 'anywhere' ? 'In India' : `${data.area.name}`}
            <span className="ml-2 text-sm font-normal text-gray-500">
              {pluralize(arranged.length, 'place')}
            </span>
          </h2>
          {priced ? (
            <p className="hidden text-sm text-gray-500 sm:block">
              Prices shown were checked recently
            </p>
          ) : null}
        </div>
        {shown.length ? (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((d) => (
              <li key={d.key}>
                <DestinationCard d={d} href={searchHref(d)} />
              </li>
            ))}
          </ul>
        ) : null}
        {arranged.length > shown.length ? (
          <div className="mt-6 text-center">
            <Link
              href={hrefFor({ showAll: true })}
              scroll={false}
              className="inline-flex items-center rounded-full border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-800 hover:border-gray-400"
            >
              Show all {arranged.length} places
            </Link>
          </div>
        ) : null}
        {shown.length ? null : (
          <p className="mt-4 rounded-xl border border-dashed border-gray-200 px-4 py-8 text-center text-gray-600">
            {view.directOnly
              ? 'No direct flights on this day. Turn off “Direct flights only” to see trips with a stop.'
              : 'No flights found for this day.'}
          </p>
        )}
      </section>

      {abroad.length ? (
        <section aria-labelledby="explore-abroad">
          <h2 id="explore-abroad" className="text-lg font-semibold text-gray-900">
            {data.area.kind === 'anywhere' ? 'Popular abroad' : 'Cities'}
            <span className="ml-2 text-sm font-normal text-gray-500">
              {pluralize(abroad.length, 'place')}
            </span>
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            We have no schedule data outside India yet. Open a city to see live prices.
          </p>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {arrange(abroad, { ...view, directOnly: false, state: null, showAll: true }).map(
              (d) => (
                <li key={d.key}>
                  <Link
                    href={searchHref(d)}
                    className="group flex h-full items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 transition hover:border-blue-200 hover:shadow-sm"
                  >
                    <span
                      aria-hidden
                      className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"
                    >
                      <Globe2 className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-gray-900">{d.city}</span>
                      <span className="block truncate text-sm text-gray-500">
                        {d.price
                          ? `${moneyText(d.price.lowest * 100, { round: true })} checked`
                          : d.countryName}
                      </span>
                    </span>
                  </Link>
                </li>
              ),
            )}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={on ? 'true' : undefined}
      className={cn(
        'inline-flex rounded-full border px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
        on
          ? 'border-navy-900 bg-navy-900 text-white'
          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
      )}
    >
      {children}
    </Link>
  );
}

function DestinationCard({ d, href }: { d: ExploreDestinationDto; href: string }) {
  const s = d.schedule;
  const direct = s && s.directThatDay > 0;
  return (
    <Link
      href={href}
      className="group flex h-full min-h-32 overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_10px_30px_rgb(14_21_36/0.08)]"
    >
      <div className="relative w-24 shrink-0 overflow-hidden bg-gray-100 sm:w-32">
        <DestinationPhoto
          code={d.codes[0]!}
          sizes="128px"
          tone="light"
          className="transition-transform duration-500 group-hover:scale-[1.04]"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3.5 sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-gray-900">{d.city}</h3>
            <p className="truncate text-sm text-gray-500">
              {d.regionName ?? d.countryName}
              {d.codes.length > 1 ? ` · ${d.codes.join(', ')}` : ` · ${d.codes[0]}`}
            </p>
          </div>
          {d.price ? (
            <p className="shrink-0 text-right">
              <span className="block text-base font-bold text-success-700 tabular">
                {moneyText(d.price.lowest * 100, { round: true })}
              </span>
              <span className="block text-xs text-gray-500">checked</span>
            </p>
          ) : null}
        </div>
        <div className="mt-auto flex items-center gap-x-3 overflow-hidden pt-3 text-sm whitespace-nowrap sm:gap-x-4">
          {s ? (
            <>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5',
                  direct ? 'font-medium text-gray-800' : 'text-gray-600',
                )}
              >
                <Plane aria-hidden className="size-4" />
                {direct
                  ? `${pluralize(s.directThatDay, 'direct flight')}`
                  : s.fewestStops === 1
                    ? '1 stop'
                    : s.fewestStops === null
                      ? 'No flights this day'
                      : `${s.fewestStops} stops`}
              </span>
              {s.fastestMin !== null ? (
                <span className="inline-flex items-center gap-1.5 text-gray-600">
                  <Clock3 aria-hidden className="size-4" />
                  {duration(s.fastestMin)}
                </span>
              ) : null}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-gray-600">
              <Search aria-hidden className="size-4" />
              See prices
            </span>
          )}
        </div>
        {/* Always one line, so every card in a row has the same height. */}
        <p className="mt-1.5 truncate text-xs text-gray-500">
          {s && s.airlines.length
            ? `${s.airlines.slice(0, 3).join(' · ')}${s.airlines.length > 3 ? ` +${s.airlines.length - 3}` : ''}`
            : '\u00a0'}
        </p>
      </div>
    </Link>
  );
}
