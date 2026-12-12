'use client';

import { resolveCity, type City } from '@ft/domain';
import { MapPin } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { autoPlace, place } from '@/lib/anchored';
import { cn } from '@/lib/cn';
import { filterCities } from '@/lib/cities';

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLowerCase();
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span className="font-bold">{text.slice(i, i + q.length)}</span>
      {text.slice(i + q.length)}
    </>
  );
}

const shortName = (c: City) => c.name.replace(/\s*\(.*\)/, '');
const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());

/**
 * Editable combobox with a listbox popup (WAI-ARIA APG, aria-autocomplete="list").
 * ↓/↑ move the active option, Enter selects, Esc closes and restores the previous value,
 * Alt+↓ opens. The selected IATA code is submitted through a hidden input named `name`.
 * The listbox is a manual native popover: in the top layer it is never clipped by a card or
 * dialog. It opens under the field and flips above only when there is no room for ~3 rows.
 */
export function CityCombobox({
  label,
  name,
  value,
  onChange,
  placeholder = 'City or code',
  error,
  icon,
  variant = 'field',
  autoFocus,
  className,
}: {
  label: string;
  name: string;
  value: string | null;
  onChange: (code: string | null) => void;
  placeholder?: string;
  error?: string;
  icon?: ReactNode;
  /** `segment` renders the label-over-value style used inside the hero search card. */
  variant?: 'field' | 'segment';
  autoFocus?: boolean;
  className?: string;
}) {
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const selected = useMemo(() => (value ? (resolveCity(value) ?? null) : null), [value]);
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const root = rootRef.current;
    if (!open || !list || !root) return;
    // Browsers without the Popover API still get a fixed-position list from place().
    if (typeof list.showPopover === 'function') list.showPopover();
    // Like the old in-flow list it opens below the field; it flips only when fewer than ~3 rows fit.
    const opts = {
      side: 'bottom',
      align: 'start',
      offset: 8,
      matchWidth: true,
      minHeight: 180,
    } as const;
    place(root, list, opts);
    return autoPlace(root, list, opts);
  }, [open]);

  const text = query ?? (selected ? shortName(selected) : '');
  const matches = useMemo(() => filterCities(query ?? '', 8), [query]);
  const activeIndex = Math.min(active, Math.max(matches.length - 1, 0));

  const commit = (city: City) => {
    onChange(city.code);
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
        if (!open) {
          setOpen(true);
          if (e.altKey) return;
        } else setActive((i) => Math.min(i + 1, matches.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (open) setActive((i) => Math.max(i - 1, 0));
        break;
      case 'Enter': {
        if (!open) return;
        const m = matches[activeIndex];
        if (m) {
          e.preventDefault();
          commit(m.city);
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
        if (open && query) {
          const m = matches[activeIndex];
          if (m) commit(m.city);
        } else setOpen(false);
        break;
    }
  };

  const onBlur = () => {
    // Exact typed matches ("bombay", "PAT") are accepted on blur; anything else reverts.
    if (query !== null) {
      const exact = resolveCity(query);
      if (exact) onChange(exact.code);
    }
    cancel();
  };

  const errorId = `${id}-error`;
  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <label
        htmlFor={inputId}
        className={cn(
          'block',
          variant === 'segment'
            ? 'text-xs font-semibold text-gray-600'
            : 'mb-1.5 text-sm font-semibold text-navy-900',
        )}
      >
        {label}
      </label>
      <div className="relative flex items-center">
        {icon ? (
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute text-navy-400 [&_svg]:size-5',
              variant === 'segment' ? 'left-0' : 'left-3',
            )}
          >
            {icon}
          </span>
        ) : null}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && matches[activeIndex] ? `${id}-opt-${matches[activeIndex].city.code}` : undefined
          }
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={(e) => e.currentTarget.select()}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          className={cn(
            'w-full truncate bg-transparent text-navy-900 placeholder:text-gray-500 focus-visible:outline-none',
            variant === 'segment'
              ? cn('h-7 text-base font-semibold', icon && 'pl-7', selected && 'pr-12')
              : cn(
                  'h-11 rounded-md border border-gray-400 bg-white px-3 text-base shadow-xs hover:border-gray-500 focus-visible:border-navy-700 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-orange-600',
                  icon && 'pl-10',
                  selected && 'pr-14',
                  error && 'border-danger-600',
                ),
          )}
        />
        {selected && query === null ? (
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute rounded-xs bg-navy-50 px-1.5 py-0.5 text-xs font-bold tracking-wide text-navy-800',
              variant === 'segment' ? 'right-0' : 'right-3',
            )}
          >
            {selected.code}
          </span>
        ) : null}
      </div>
      <input type="hidden" name={name} value={selected?.code ?? ''} />
      {error ? (
        <p id={errorId} className="mt-1.5 text-sm font-medium text-danger-700">
          {error}
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {open ? (matches.length ? `${matches.length} airports` : 'No matching airports') : ''}
      </p>
      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          popover="manual"
          aria-label={`${label} suggestions`}
          className="z-40 max-h-[min(20rem,var(--ft-available-h,20rem))] min-w-72 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1.5 shadow-lg motion-safe:animate-rise-in"
        >
          {matches.length === 0 ? (
            <li role="presentation" className="flex gap-3 p-3 text-sm text-gray-600">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>We don&apos;t serve &lsquo;{query}&rsquo; yet. Try a nearby airport.</span>
            </li>
          ) : (
            matches.map((m, i) => (
              <li
                key={m.city.code}
                id={`${id}-opt-${m.city.code}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commit(m.city)}
                onMouseMove={() => setActive(i)}
                className={cn(
                  'flex min-h-14 cursor-pointer items-center gap-3 rounded-md px-2 py-2',
                  i === activeIndex ? 'bg-navy-50' : 'hover:bg-gray-50',
                )}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-navy-50 text-sm font-bold tracking-wide text-navy-800 ring-1 ring-navy-100">
                  {m.city.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold text-navy-900">
                    <Highlight text={m.city.name} query={query ?? ''} />
                  </span>
                  <span className="block truncate text-sm text-gray-600">
                    {m.matchedAlias ? (
                      <>
                        Also known as{' '}
                        <Highlight text={titleCase(m.matchedAlias)} query={query ?? ''} />
                      </>
                    ) : (
                      m.city.state
                    )}
                  </span>
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
