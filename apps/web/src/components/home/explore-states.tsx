'use client';

import { Globe2, MapPin } from 'lucide-react';
import Link from 'next/link';
import { useId, useSyncExternalStore } from 'react';
import { FillPhoto } from '@/components/ui/destination-photo';
import { cn } from '@/lib/cn';
import type { Photo } from '@/lib/images';

/** Busiest Indian origins; the choice is remembered on this device only (no account needed). */
const ORIGINS = [
  { codes: 'DEL', name: 'Delhi' },
  { codes: 'BOM,NMI', name: 'Mumbai' },
  { codes: 'BLR', name: 'Bengaluru' },
  { codes: 'HYD', name: 'Hyderabad' },
  { codes: 'MAA', name: 'Chennai' },
  { codes: 'CCU', name: 'Kolkata' },
  { codes: 'PNQ', name: 'Pune' },
  { codes: 'AMD', name: 'Ahmedabad' },
  { codes: 'PAT', name: 'Patna' },
  { codes: 'LKO', name: 'Lucknow' },
] as const;
const KEY = 'ft-origin';

// The chosen city lives in localStorage; this tab is told about its own changes through
// `listeners`, other tabs through the storage event.
const listeners = new Set<() => void>();
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener('storage', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}
function savedOrigin(): string {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {
    // Storage can be blocked (private mode); fall back to Delhi.
  }
  return saved && ORIGINS.some((o) => o.codes === saved) ? saved : ORIGINS[0].codes;
}

export interface StateTile {
  area: string;
  name: string;
  line: string;
  photo: Photo | null;
}

/**
 * "Where can I go from my city?": a row of states that open the explore page. The origin is a
 * plain select; the tiles are ordinary links, so they work before and without JavaScript too
 * (with Delhi as the starting city).
 */
export function ExploreStates({ tiles }: { tiles: StateTile[] }) {
  const id = useId();
  const origin = useSyncExternalStore(subscribe, savedOrigin, () => ORIGINS[0].codes);
  const choose = (codes: string) => {
    try {
      window.localStorage.setItem(KEY, codes);
    } catch {
      return; // storage blocked: the select simply stays on the current city
    }
    for (const l of listeners) l();
  };
  const href = (area: string) => `/explore?${new URLSearchParams({ from: origin, to: area })}`;
  const from = ORIGINS.find((o) => o.codes === origin)?.name ?? 'Delhi';

  return (
    <section aria-labelledby="states-title" className="container-page">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="states-title" className="text-h3 text-gray-900">
            Explore India by state
          </h2>
          <p className="mt-1 text-gray-600">
            Every city you can fly to, with direct flights and the fastest trip.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-from`} className="text-sm text-gray-600">
            Flying from
          </label>
          <span className="relative">
            <MapPin
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-blue-600"
            />
            <select
              id={`${id}-from`}
              value={origin}
              onChange={(e) => choose(e.target.value)}
              className="h-10 rounded-full border border-gray-200 bg-white pr-9 pl-9 text-sm font-semibold text-gray-900 hover:border-gray-300"
            >
              {ORIGINS.map((o) => (
                <option key={o.codes} value={o.codes}>
                  {o.name}
                </option>
              ))}
            </select>
          </span>
        </div>
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map((t, i) => (
          <li key={t.area} className={cn(i >= 6 && 'max-md:hidden')}>
            <Link
              href={href(t.area)}
              className="group relative block aspect-[4/3] overflow-hidden rounded-2xl bg-gray-900"
            >
              {t.photo ? (
                <FillPhoto
                  photo={t.photo}
                  sizes="(min-width: 768px) 25vw, 50vw"
                  className="opacity-90 transition-transform duration-500 group-hover:scale-[1.04]"
                />
              ) : (
                <div
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-br from-blue-700 via-navy-800 to-navy-950"
                />
              )}
              <div
                aria-hidden
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                <p className="text-lg leading-tight font-semibold">{t.name}</p>
                <p className="mt-0.5 truncate text-sm text-white/80">{t.line}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm">
        <Link
          href={href('anywhere')}
          className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:text-blue-800"
        >
          <Globe2 aria-hidden className="size-4" />
          Everywhere you can fly from {from}
        </Link>
      </p>
    </section>
  );
}
