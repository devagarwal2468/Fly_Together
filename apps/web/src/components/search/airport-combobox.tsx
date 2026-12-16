'use client';

import { PlaceDto } from '@ft/contracts';
import { Building2, Globe2, MapPin, Map as MapIcon, Plane } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { z } from 'zod';
import { autoPlace, place } from '@/lib/anchored';
import { cn } from '@/lib/cn';
import {
  ANYWHERE,
  isArea,
  localPlaces,
  placeFromDto,
  POPULAR_PLACES,
  type Place,
} from '@/lib/places';

const Answer = z.object({ places: z.array(PlaceDto) });

/**
 * Airport type-ahead for every airport with scheduled flights, in India and abroad. Suggestions
 * come from /api/airports (debounced; stale answers are dropped). If that route fails, the bundled
 * list of Indian airports is used, so the field never goes dead.
 */
function usePlaces(query: string | null, areas: boolean): { places: Place[]; loading: boolean } {
  const r = useAirportPlaces(query);
  const q = query?.trim().toLowerCase() ?? '';
  if (!areas) return { ...r, places: r.places.filter((p) => !isArea(p)) };
  // "Anywhere" leads the destination list until the traveller types something else.
  const wantsAnywhere = !q || 'anywhere'.startsWith(q) || 'everywhere'.startsWith(q);
  return { ...r, places: wantsAnywhere ? [ANYWHERE, ...r.places] : r.places };
}

function useAirportPlaces(query: string | null): { places: Place[]; loading: boolean } {
  const q = query?.trim() ?? '';
  const [state, setState] = useState<{ q: string; places: Place[] } | null>(null);
  useEffect(() => {
    if (!q) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/airports?${new URLSearchParams({ q, limit: '8' })}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = Answer.parse(await res.json());
        setState({ q, places: body.places.map(placeFromDto) });
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setState({ q, places: localPlaces(q, 8) });
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);
  if (!q) return { places: POPULAR_PLACES, loading: false };
  if (state?.q === q) return { places: state.places, loading: false };
  // While the answer is on its way, keep the bundled matches so the list does not flash empty.
  return { places: localPlaces(q, 8), loading: true };
}

/**
 * WAI-ARIA APG editable combobox with a listbox popup. ↓/↑ move, Enter selects, Esc restores the
 * previous value. The chosen airport codes are submitted through a hidden input named `name`.
 */
export function AirportCombobox({
  label,
  name,
  value,
  onChange,
  placeholder = 'City or airport',
  error,
  icon,
  areas = false,
  className,
}: {
  label: string;
  name: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  placeholder?: string;
  error?: string;
  icon?: ReactNode;
  /** Offer whole states, countries and "Anywhere" (destination field only). */
  areas?: boolean;
  className?: string;
}) {
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const { places, loading } = usePlaces(query, areas);
  const activeIndex = Math.min(active, Math.max(places.length - 1, 0));

  useLayoutEffect(() => {
    const list = listRef.current;
    const root = rootRef.current;
    if (!open || !list || !root) return;
    if (typeof list.showPopover === 'function') list.showPopover();
    const opts = {
      side: 'bottom',
      align: 'start',
      offset: 10,
      matchWidth: true,
      minHeight: 180,
    } as const;
    place(root, list, opts);
    return autoPlace(root, list, opts);
  }, [open]);

  const commit = (p: Place) => {
    onChange(p);
    setQuery(null);
    setOpen(false);
  };
  const cancel = () => {
    setQuery(null);
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!open) setOpen(true);
        else setActive((i) => Math.min(i + 1, places.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (open) setActive((i) => Math.max(i - 1, 0));
        break;
      case 'Enter': {
        const p = open ? places[activeIndex] : undefined;
        if (p) {
          e.preventDefault();
          commit(p);
        }
        break;
      }
      case 'Escape':
        if (open || query !== null) {
          e.preventDefault();
          cancel();
        }
        break;
      case 'Tab':
        if (open && query && places[activeIndex]) commit(places[activeIndex]);
        else setOpen(false);
        break;
    }
  };

  const optionId = (p: Place) => `${id}-opt-${p.codes.replace(/,/g, '-')}`;
  const errorId = `${id}-error`;
  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <label htmlFor={inputId} className="block text-xs font-medium text-gray-500">
        {label}
      </label>
      <div className="relative flex items-center">
        {icon ? (
          <span
            aria-hidden
            className="pointer-events-none absolute left-0 text-gray-400 [&_svg]:size-[18px]"
          >
            {icon}
          </span>
        ) : null}
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && places[activeIndex] ? optionId(places[activeIndex]) : undefined
          }
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={query ?? value?.label ?? ''}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={(e) => e.currentTarget.select()}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={cancel}
          className={cn(
            'h-7 w-full truncate bg-transparent text-base font-semibold text-gray-900 placeholder:font-normal placeholder:text-gray-400 focus-visible:outline-none',
            icon && 'pl-7',
            value && query === null && 'pr-12',
          )}
        />
        {value && query === null ? (
          <span
            aria-hidden
            className="pointer-events-none absolute right-0 text-xs font-semibold tracking-wide text-gray-400"
          >
            {value.badge === 'ALL'
              ? value.codes.replace(/,/g, ' · ')
              : isArea(value)
                ? ''
                : value.badge}
          </span>
        ) : null}
      </div>
      <input type="hidden" name={name} value={value?.codes ?? ''} />
      {error ? (
        <p id={errorId} className="mt-1 text-sm font-medium text-danger-700">
          {error}
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {open && !loading
          ? places.length
            ? `${places.length} suggestions`
            : 'No airports found'
          : ''}
      </p>
      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          popover="manual"
          aria-label={`${label} suggestions`}
          aria-busy={loading || undefined}
          className="z-40 max-h-[min(22rem,var(--ft-available-h,22rem))] min-w-80 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl motion-safe:animate-rise-in"
        >
          {!query ? (
            <li role="presentation" className="px-3 pt-2 pb-1 text-xs font-medium text-gray-500">
              Popular
            </li>
          ) : null}
          {places.length === 0 ? (
            <li role="presentation" className="flex gap-3 p-3 text-sm text-gray-600">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>No city, state or country matches &lsquo;{query}&rsquo;.</span>
            </li>
          ) : (
            places.map((p, i) => (
              <li
                key={p.codes}
                id={optionId(p)}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commit(p)}
                onMouseMove={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5',
                  i === activeIndex ? 'bg-blue-50' : 'hover:bg-gray-50',
                )}
              >
                <PlaceIcon place={p} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-gray-900">{p.label}</span>
                  {p.detail ? (
                    <span className="block truncate text-sm text-gray-500">{p.detail}</span>
                  ) : null}
                </span>
                {p.badge ? (
                  <span
                    className={cn(
                      'shrink-0 text-xs font-semibold tracking-wide',
                      p.badge === 'ALL' || isArea(p) ? 'text-blue-700' : 'text-gray-500',
                    )}
                  >
                    {p.badge === 'ALL' ? 'All' : isArea(p) ? 'Explore' : p.badge}
                  </span>
                ) : null}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

/** A small icon telling an airport, a city, a whole area and anywhere apart at a glance. */
function PlaceIcon({ place: p }: { place: Place }) {
  const Icon =
    p.kind === 'anywhere'
      ? Globe2
      : p.kind === 'area'
        ? MapIcon
        : p.kind === 'city'
          ? Building2
          : Plane;
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-lg',
        isArea(p) ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-500',
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
