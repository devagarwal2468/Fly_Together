'use client';

import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import { ArrowLeftRight, LoaderCircle, PlaneLanding, PlaneTakeoff, Search } from 'lucide-react';
import Form from 'next/form';
import { useId, useState, type FormEvent } from 'react';
import { useFormStatus } from 'react-dom';
import { buttonClasses } from '@/components/ui/button';
import { todayIst } from '@/lib/format';
import { useNow } from '@/lib/hooks/use-now';
import { cn } from '@/lib/cn';
import { isArea, type Place } from '@/lib/places';
import { AirportCombobox } from './airport-combobox';

export interface SearchDefaults {
  from?: Place | null;
  to?: Place | null;
  date?: string | null;
  /** Set for a return trip. */
  returnDate?: string | null;
  seats?: number | null;
  /** Kept from the current search so a new search does not reset it. */
  tolerance?: number | null;
}

/**
 * The one search form: From, To, date, travellers. A GET to /search through next/form, so it
 * works without JavaScript; with JavaScript it checks the fields first.
 */
export function SearchCard({
  defaults = {},
  ctaLabel = 'Search',
  className,
}: {
  defaults?: SearchDefaults;
  ctaLabel?: string;
  className?: string;
}) {
  const id = useId();
  const [from, setFrom] = useState<Place | null>(defaults.from ?? null);
  const [to, setTo] = useState<Place | null>(defaults.to ?? null);
  const [date, setDate] = useState(defaults.date ?? '');
  const [trip, setTrip] = useState<'one-way' | 'return'>(
    defaults.returnDate ? 'return' : 'one-way',
  );
  const [returnDate, setReturnDate] = useState(defaults.returnDate ?? '');
  const [seats, setSeats] = useState(defaults.seats ?? 1);
  const [errors, setErrors] = useState<{
    from?: string;
    to?: string;
    date?: string;
    returnDate?: string;
  }>({});
  // Read the clock after mount: the static shell must not bake in a build-time date.
  const now = useNow(60 * 60_000);
  const minDate = now ? todayIst(now) : undefined;

  // Exploring a state, a country or anywhere is one way.
  const withReturn = trip === 'return' && !isArea(to);
  const validate = (e: FormEvent<HTMLFormElement>) => {
    const next: typeof errors = {};
    if (!from) next.from = 'Choose where you fly from';
    if (!to) next.to = 'Choose where you are going';
    else if (from && from.codes === to.codes) next.to = 'Choose a different place';
    if (!date && !isArea(to)) next.date = 'Choose a date';
    else if (date && minDate && date < minDate) next.date = 'Choose today or later';
    if (withReturn && !returnDate) next.returnDate = 'Choose a return date';
    else if (withReturn && date && returnDate < date) next.returnDate = 'Return on or after you go';
    setErrors(next);
    if (Object.keys(next).length) e.preventDefault();
  };

  const cell = 'flex min-h-16 flex-col justify-center px-4 py-2';
  return (
    <Form
      action={isArea(to) ? '/explore' : '/search'}
      onSubmit={validate}
      noValidate
      aria-label="Search flights and groups"
      className={cn('w-full', className)}
    >
      <div role="radiogroup" aria-label="Trip type" className="mb-3 flex gap-1.5">
        {(['one-way', 'return'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={trip === t}
            disabled={t === 'return' && isArea(to)}
            onClick={() => setTrip(t)}
            className={cn(
              'h-8 rounded-full px-3.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              trip === t
                ? 'bg-navy-900 text-white'
                : 'bg-white/80 text-gray-700 ring-1 ring-gray-200 hover:ring-gray-300',
            )}
          >
            {t === 'one-way' ? 'One way' : 'Return'}
          </button>
        ))}
      </div>
      <div
        className={cn(
          'grid rounded-2xl border border-gray-200 bg-white p-1.5 shadow-[0_8px_30px_rgb(14_21_36/0.08)] lg:items-center',
          withReturn
            ? 'lg:grid-cols-[1fr_auto_1fr_9.5rem_9.5rem_8.5rem_auto]'
            : 'lg:grid-cols-[1fr_auto_1fr_11rem_9rem_auto]',
        )}
      >
        <div className={cn(cell, 'border-b border-gray-100 lg:border-0')}>
          <AirportCombobox
            label="From"
            name="from"
            value={from}
            onChange={(p) => {
              setFrom(p);
              setErrors((x) => ({ ...x, from: undefined }));
            }}
            icon={<PlaneTakeoff />}
            error={errors.from}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            // A state, country or "anywhere" can only be a destination.
            if (isArea(to)) return;
            setFrom(to);
            setTo(from);
          }}
          aria-label="Swap From and To"
          className="mx-auto -my-4 grid size-8 place-items-center rounded-full border border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:text-gray-800 lg:my-0"
        >
          <ArrowLeftRight aria-hidden className="size-3.5 rotate-90 lg:rotate-0" />
        </button>
        <div className={cn(cell, 'border-b border-gray-100 lg:border-0')}>
          <AirportCombobox
            label="To"
            name="to"
            value={to}
            onChange={(p) => {
              setTo(p);
              setErrors((x) => ({ ...x, to: undefined }));
            }}
            icon={<PlaneLanding />}
            error={errors.to}
            areas
            placeholder="City, state, country or anywhere"
          />
        </div>
        <div className={cn(cell, 'border-b border-gray-100 lg:border-0 lg:border-l')}>
          <label htmlFor={`${id}-date`} className="text-xs font-medium text-gray-500">
            {withReturn ? 'Depart' : 'Travel date'}
          </label>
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
            className="h-7 w-full bg-transparent text-base font-semibold text-gray-900 focus-visible:outline-none [&::-webkit-calendar-picker-indicator]:opacity-50"
          />
          {errors.date ? (
            <p id={`${id}-date-error`} className="mt-1 text-sm font-medium text-danger-700">
              {errors.date}
            </p>
          ) : null}
        </div>
        {withReturn ? (
          <div className={cn(cell, 'border-b border-gray-100 lg:border-0 lg:border-l')}>
            <label htmlFor={`${id}-return`} className="text-xs font-medium text-gray-500">
              Return
            </label>
            <input
              id={`${id}-return`}
              type="date"
              name="returnDate"
              min={date || minDate}
              value={returnDate}
              onChange={(e) => {
                setReturnDate(e.target.value);
                setErrors((x) => ({ ...x, returnDate: undefined }));
              }}
              aria-invalid={errors.returnDate ? true : undefined}
              aria-describedby={errors.returnDate ? `${id}-return-error` : undefined}
              className="h-7 w-full bg-transparent text-base font-semibold text-gray-900 focus-visible:outline-none [&::-webkit-calendar-picker-indicator]:opacity-50"
            />
            {errors.returnDate ? (
              <p id={`${id}-return-error`} className="mt-1 text-sm font-medium text-danger-700">
                {errors.returnDate}
              </p>
            ) : null}
          </div>
        ) : null}
        <div className={cn(cell, 'lg:border-l lg:border-gray-100')}>
          <label htmlFor={`${id}-seats`} className="text-xs font-medium text-gray-500">
            Travellers
          </label>
          <select
            id={`${id}-seats`}
            name="seats"
            value={seats}
            onChange={(e) => setSeats(Number(e.target.value))}
            className="h-7 w-full bg-transparent text-base font-semibold text-gray-900 focus-visible:outline-none"
          >
            {Array.from({ length: MAX_SEATS_PER_BOOKING }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'traveller' : 'travellers'}
              </option>
            ))}
          </select>
        </div>
        <div className="p-1.5">
          <SubmitButton label={ctaLabel} />
        </div>
      </div>
      {defaults.tolerance ? (
        <input type="hidden" name="tolerance" value={defaults.tolerance} />
      ) : null}
    </Form>
  );
}

/** Shows "Searching…" at once while the next page loads (next/form keeps the old page until then). */
function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-disabled={pending || undefined}
      className={buttonClasses({
        variant: 'accent',
        size: 'lg',
        block: true,
        className: 'rounded-xl lg:w-auto lg:min-w-32 lg:px-6',
      })}
    >
      {pending ? (
        <LoaderCircle aria-hidden className="size-5 animate-spin" />
      ) : (
        <Search aria-hidden className="size-5" />
      )}
      {pending ? 'Searching…' : label}
    </button>
  );
}
