import type { AirportDto, ExploreDestinationDto } from '@ft/contracts';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { Suspense } from 'react';
import {
  ExploreResults,
  parseExploreView,
  type ExploreView,
} from '@/components/explore/explore-results';
import { CollapsibleSearch } from '@/components/search/collapsible-search';
import { SearchCard } from '@/components/search/search-card';
import { Alert } from '@/components/ui/alert';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import {
  addDaysIso,
  formatTravelDate,
  formatTravelDateLong,
  pluralize,
  todayIst,
} from '@/lib/format';
import { ANYWHERE, localPlace, parseArea, parseCodes, type Place } from '@/lib/places';
import { exploreFlights } from '@/lib/server/api/flights';

export const metadata: Metadata = {
  title: 'Explore where you can fly',
  description:
    'Every city you can fly to from your airport, in a state, a country or anywhere: direct flights, fastest trips and airlines from the official schedule.',
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const isDate = (s: string | undefined): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

function originPlace(list: AirportDto[]): Place {
  const codes = list.map((a) => a.code).join(',');
  const first = list[0]!;
  return list.length === 1
    ? { codes, label: first.city, detail: first.name, badge: first.code, kind: 'airport' }
    : { codes, label: first.city, detail: `All airports · ${codes}`, badge: 'ALL', kind: 'city' };
}

async function ExploreBody({ searchParams }: { searchParams: SP }) {
  await io(); // the default date is relative to today
  const sp = await searchParams;
  const today = todayIst(new Date());
  const from = parseCodes(one(sp.from));
  const area = parseArea(one(sp.to)) ?? 'anywhere';
  const rawDate = one(sp.date);
  const date = isDate(rawDate) && rawDate >= today ? rawDate : addDaysIso(today, 7);
  const seats = Math.min(Math.max(Number(one(sp.seats)) || 1, 1), 9);
  const view = parseExploreView(sp);
  const res = from ? await exploreFlights({ from, to: area, date }) : null;

  const toPlace: Place =
    area === 'anywhere'
      ? ANYWHERE
      : res?.ok
        ? {
            codes: res.data.area.code,
            label: res.data.area.name,
            detail: res.data.area.kind === 'region' ? 'State' : 'Country',
            badge: res.data.area.kind === 'region' ? 'STATE' : 'COUNTRY',
            kind: 'area',
          }
        : { codes: area, label: area, detail: '', badge: '', kind: 'area' };
  const fromPlace = from ? (res?.ok ? originPlace(res.data.from) : localPlace(from)) : null;

  const hrefFor = (v: Partial<ExploreView>) => {
    const next = { ...view, ...v };
    const q = new URLSearchParams({ from: from ?? '', to: area, date });
    if (seats > 1) q.set('seats', String(seats));
    if (next.sort !== 'popular') q.set('sort', next.sort);
    if (next.directOnly) q.set('direct', '1');
    if (next.state) q.set('state', next.state);
    // Changing the sort or a filter starts again from the first page.
    if (v.showAll ?? (view.showAll && !('sort' in v || 'directOnly' in v || 'state' in v)))
      q.set('all', '1');
    return `/explore?${q.toString()}`;
  };
  const searchHref = (d: ExploreDestinationDto) =>
    `/search?${new URLSearchParams({ from: from ?? '', to: d.codes.join(','), date, seats: String(seats) })}`;

  return (
    <>
      <div className="border-b border-gray-100 bg-gray-50/60">
        <div className="container-page py-5 sm:py-6">
          {(() => {
            const card = (
              <SearchCard
                key={`${from}-${area}-${date}`}
                defaults={{ from: fromPlace, to: toPlace, date, seats }}
                ctaLabel="Explore"
              />
            );
            return fromPlace && toPlace && res?.ok ? (
              <CollapsibleSearch
                title={`${fromPlace.label} → ${toPlace.label}`}
                detail={`${formatTravelDate(date)} · ${pluralize(seats, 'traveller')}`}
              >
                {card}
              </CollapsibleSearch>
            ) : (
              card
            );
          })()}
        </div>
      </div>
      <div className="container-page py-8 sm:py-10">
        {!from ? (
          <Alert tone="info" title="Where do you fly from?">
            Choose your airport above to see every place you can fly to.
          </Alert>
        ) : res === null || !res.ok ? (
          res && !res.ok && res.error.status === 404 ? (
            <Alert tone="warning" role="alert" title="We could not find that place">
              Try a city, a state such as Kerala, or a country such as Thailand.
            </Alert>
          ) : (
            <ServiceUnavailable
              title="Explore is not loading right now"
              requestId={res && !res.ok ? res.error.requestId : undefined}
            >
              <p>The flight service did not answer. Try again in a minute.</p>
            </ServiceUnavailable>
          )
        ) : (
          <>
            <header className="mb-6">
              <p className="text-sm font-semibold tracking-wide text-blue-700 uppercase">Explore</p>
              <h1 className="mt-1 text-h2 text-gray-900">
                {fromPlace?.label} to{' '}
                {res.data.area.kind === 'anywhere' ? 'anywhere' : res.data.area.name}
              </h1>
              <p className="mt-1 text-gray-600">
                {formatTravelDateLong(date)} · from the official DGCA schedule
              </p>
            </header>
            <ExploreResults data={res.data} view={view} hrefFor={hrefFor} searchHref={searchHref} />
          </>
        )}
      </div>
    </>
  );
}

export default function ExplorePage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense
      fallback={
        <div className="container-page py-10" aria-busy="true">
          <div className="h-20 rounded-2xl bg-gray-100" />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-32 rounded-2xl bg-gray-100" />
            ))}
          </div>
        </div>
      }
    >
      <ExploreBody searchParams={searchParams} />
    </Suspense>
  );
}
