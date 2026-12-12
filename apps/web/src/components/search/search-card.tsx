'use client';

import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import {
  ArrowLeftRight,
  CalendarDays,
  CalendarRange,
  PlaneLanding,
  PlaneTakeoff,
  Search,
} from 'lucide-react';
import Form from 'next/form';
import { useId, useState, type FormEvent } from 'react';
import { useNow } from '@/lib/hooks/use-now';
import { todayIst } from '@/lib/format';
import { buttonClasses } from '@/components/ui/button';
import { Stepper } from '@/components/ui/stepper';
import { cn } from '@/lib/cn';
import { CityCombobox } from './city-combobox';

export interface SearchDefaults {
  from?: string | null;
  to?: string | null;
  date?: string | null;
  returnDate?: string | null;
  seats?: number | null;
  tolerance?: number | null;
}

const TOLERANCES = [
  { value: 0, label: 'Exact date' },
  { value: 1, label: '± 1 day' },
  { value: 2, label: '± 2 days' },
  { value: 3, label: '± 3 days' },
];

/**
 * Hero / results search (design spec §3.2). Submits a GET to /search via next/form, so it works
 * without JavaScript too; with JS it validates inline first.
 */
export function SearchCard({
  defaults = {},
  ctaLabel = 'Find My Travel Group',
  ctaVariant = 'accent',
  compact = false,
  showTolerance = true,
}: {
  defaults?: SearchDefaults;
  ctaLabel?: string;
  ctaVariant?: 'accent' | 'primary';
  compact?: boolean;
  /** Off where the page offers its own tolerance control; the value is still submitted. */
  showTolerance?: boolean;
}) {
  const id = useId();
  const [from, setFrom] = useState<string | null>(defaults.from ?? null);
  const [to, setTo] = useState<string | null>(defaults.to ?? null);
  const [date, setDate] = useState(defaults.date ?? '');
  const [returnDate, setReturnDate] = useState(defaults.returnDate ?? '');
  const [seats, setSeats] = useState(defaults.seats ?? 1);
  const [tolerance, setTolerance] = useState(defaults.tolerance ?? 0);
  const [errors, setErrors] = useState<{
    from?: string;
    to?: string;
    date?: string;
    returnDate?: string;
  }>({});
  const [swapTurn, setSwapTurn] = useState(false);
  // Read the clock after mount: the static shell must not bake in a build-time date.
  const now = useNow(60 * 60_000);
  const minDate = now ? todayIst(now) : undefined;

  const validate = (e: FormEvent<HTMLFormElement>) => {
    const next: typeof errors = {};
    if (!from) next.from = 'Choose where you fly from';
    if (!to) next.to = 'Choose where you are going';
    else if (from && from === to) next.to = "Choose a different city from 'From'";
    if (!date) next.date = 'Choose a travel date';
    else if (minDate && date < minDate) next.date = 'Choose today or a later date';
    if (returnDate && date && returnDate < date)
      next.returnDate = 'Return on or after the travel date';
    setErrors(next);
    if (Object.keys(next).length) e.preventDefault();
  };

  const swap = () => {
    setFrom(to);
    setTo(from);
    setSwapTurn((t) => !t);
  };

  const segment =
    'relative flex min-h-[3.5rem] flex-col justify-center px-4 py-2 lg:min-h-0 lg:py-0';
  return (
    <Form
      action="/search"
      onSubmit={validate}
      noValidate
      aria-label="Find a travel group"
      className="w-full"
    >
      <div
        className={cn(
          'rounded-2xl border border-gray-200 bg-white shadow-lg',
          compact ? 'p-1.5' : 'p-2',
        )}
      >
        {/* Two rows from lg: route on top; dates, travellers and the button below. */}
        <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-stretch">
          {/* From / To share a block on mobile with the swap button on the divider. */}
          <div className="relative flex min-w-0 flex-col lg:h-[4.5rem] lg:basis-full lg:flex-row lg:border-b lg:border-gray-200">
            <div className={cn(segment, 'border-b border-gray-200 lg:flex-1 lg:border-b-0')}>
              <CityCombobox
                variant="segment"
                label="From"
                name="from"
                value={from}
                onChange={(c) => {
                  setFrom(c);
                  setErrors((x) => ({ ...x, from: undefined }));
                }}
                icon={<PlaneTakeoff />}
                error={errors.from}
              />
            </div>
            <button
              type="button"
              onClick={swap}
              aria-label="Swap From and To"
              className="absolute top-1/2 right-4 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-gray-300 bg-white text-navy-700 shadow-xs hover:border-gray-400 hover:bg-gray-50 lg:relative lg:top-auto lg:right-auto lg:mx-[-1.375rem] lg:size-9 lg:translate-y-0 lg:self-center"
            >
              <ArrowLeftRight
                aria-hidden
                className={cn(
                  'size-4 rotate-90 transition-transform duration-[var(--ft-dur-base)] ease-[var(--ease-in-out)] lg:rotate-0',
                  swapTurn && 'motion-safe:-rotate-90 lg:motion-safe:rotate-180',
                )}
              />
            </button>
            <div
              className={cn(segment, 'border-b border-gray-200 lg:flex-1 lg:border-b-0 lg:pl-8')}
            >
              <CityCombobox
                variant="segment"
                label="To"
                name="to"
                value={to}
                onChange={(c) => {
                  setTo(c);
                  setErrors((x) => ({ ...x, to: undefined }));
                }}
                icon={<PlaneLanding />}
                error={errors.to}
              />
            </div>
          </div>
          <div
            className={cn(
              segment,
              'border-b border-gray-200 lg:h-[4.5rem] lg:flex-1 lg:border-b-0',
            )}
          >
            <label htmlFor={`${id}-date`} className="text-xs font-semibold text-gray-600">
              Travel date
            </label>
            <div className="relative flex items-center">
              <CalendarDays
                aria-hidden
                className="pointer-events-none absolute left-0 size-5 text-navy-400"
              />
              <input
                id={`${id}-date`}
                type="date"
                name="date"
                min={minDate}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setErrors((x) => ({ ...x, date: undefined }));
                }}
                aria-invalid={errors.date ? true : undefined}
                aria-describedby={errors.date ? `${id}-date-error` : undefined}
                className="h-7 w-full bg-transparent pl-7 text-base font-semibold text-navy-900 focus-visible:outline-none [&::-webkit-calendar-picker-indicator]:opacity-60"
              />
            </div>
            {errors.date ? (
              <p id={`${id}-date-error`} className="mt-1 text-sm font-medium text-danger-700">
                {errors.date}
              </p>
            ) : null}
          </div>
          <div aria-hidden className="hidden w-px self-stretch bg-gray-200 lg:my-3 lg:block" />
          <div
            className={cn(
              segment,
              'border-b border-gray-200 lg:h-[4.5rem] lg:flex-1 lg:border-b-0',
            )}
          >
            <label htmlFor={`${id}-return`} className="text-xs font-semibold text-gray-600">
              Return <span className="font-normal">(optional)</span>
            </label>
            <div className="relative flex items-center">
              <CalendarDays
                aria-hidden
                className="pointer-events-none absolute left-0 size-5 text-navy-400"
              />
              <input
                id={`${id}-return`}
                type="date"
                // Only sent when chosen, so a one-way search keeps a clean URL.
                name={returnDate ? 'returnDate' : undefined}
                min={date || minDate}
                value={returnDate}
                onChange={(e) => {
                  setReturnDate(e.target.value);
                  setErrors((x) => ({ ...x, returnDate: undefined }));
                }}
                aria-invalid={errors.returnDate ? true : undefined}
                aria-describedby={errors.returnDate ? `${id}-return-error` : `${id}-return-hint`}
                className="h-7 w-full bg-transparent pl-7 text-base font-semibold text-navy-900 focus-visible:outline-none [&::-webkit-calendar-picker-indicator]:opacity-60"
              />
            </div>
            <p id={`${id}-return-hint`} className="sr-only">
              Leave empty for one way. Groups with a return date are shown either way.
            </p>
            {errors.returnDate ? (
              <p id={`${id}-return-error`} className="mt-1 text-sm font-medium text-danger-700">
                {errors.returnDate}
              </p>
            ) : null}
          </div>
          <div aria-hidden className="hidden w-px self-stretch bg-gray-200 lg:my-3 lg:block" />
          <div className={cn(segment, 'lg:h-[4.5rem] lg:w-56 lg:flex-none')}>
            <Stepper
              size="sm"
              label="Travellers"
              value={seats}
              onChange={setSeats}
              min={1}
              max={MAX_SEATS_PER_BOOKING}
              name="seats"
              unit="traveller"
              className="[&_[id$=-label]]:text-xs [&_[id$=-label]]:text-gray-600"
            />
          </div>
          <div className="p-2 pt-3 lg:flex lg:items-center lg:p-0 lg:pl-2">
            <button
              type="submit"
              className={buttonClasses({
                variant: ctaVariant,
                size: 'lg',
                block: true,
                className: 'lg:w-auto lg:px-5',
              })}
            >
              <Search aria-hidden className="size-5" />
              {ctaLabel}
            </button>
          </div>
        </div>
      </div>
      {!showTolerance ? <input type="hidden" name="tolerance" value={tolerance} /> : null}
      <fieldset
        className={cn(
          'mt-3 flex flex-wrap items-center gap-x-3 gap-y-2',
          !showTolerance && 'hidden',
        )}
        disabled={!showTolerance}
      >
        <legend className="sr-only">Date flexibility</legend>
        <span aria-hidden className="flex items-center gap-1.5 text-sm font-medium text-gray-600">
          <CalendarRange className="size-4 text-navy-400" />
          Date flexibility
        </span>
        <div className="flex flex-wrap gap-1.5">
          {TOLERANCES.map((t) => (
            <label
              key={t.value}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center rounded-full border px-3 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-orange-600',
                tolerance === t.value
                  ? 'border-navy-900 bg-navy-900 text-white'
                  : 'border-gray-300 bg-white text-navy-800 hover:border-gray-400',
              )}
            >
              <input
                type="radio"
                name="tolerance"
                value={t.value}
                checked={tolerance === t.value}
                onChange={() => setTolerance(t.value)}
                className="sr-only"
              />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
    </Form>
  );
}
