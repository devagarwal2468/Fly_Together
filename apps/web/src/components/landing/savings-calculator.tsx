'use client';

import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import { useId, useState } from 'react';
import { Money } from '@/components/ui/money';
import { Stepper } from '@/components/ui/stepper';
import { inputClasses } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { computeIllustrativeSaving, PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

function RupeeInput({
  id,
  label,
  hint,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-navy-900">
        {label}
      </label>
      <div className="relative">
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-display text-base font-semibold text-gray-600"
        >
          ₹
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
          className={cn(inputClasses, 'pl-7 font-display font-semibold tabular-nums')}
        />
      </div>
      <p id={`${id}-hint`} className="text-sm text-gray-600">
        {hint}
      </p>
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Illustrative calculator (not a quote). The arithmetic is calculateFareBreakdown from @ft/domain
 * with the ₹199 per-seat service fee. Defaults show the ₹18,000 → ₹12,000 example.
 */
export function SavingsCalculator() {
  const id = useId();
  const [individual, setIndividual] = useState('18000');
  const [group, setGroup] = useState('12000');
  const [seats, setSeats] = useState(1);
  const result = computeIllustrativeSaving({
    individualRupees: individual,
    groupRupees: group,
    seats,
  });

  return (
    <div className="grid overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:grid-cols-[1fr_1.05fr]">
      <form
        className="space-y-5 p-6 sm:p-8"
        onSubmit={(e) => e.preventDefault()}
        aria-label="Savings calculator inputs"
      >
        <RupeeInput
          id={`${id}-individual`}
          label="Fare you would pay alone, per person"
          hint="What you see on an airline site today for your dates."
          value={individual}
          onChange={setIndividual}
          error={!result.ok && result.field === 'individual' ? result.message : undefined}
        />
        <RupeeInput
          id={`${id}-group`}
          label="Expected group fare, per person"
          hint="A guess. Only an airline quote gives the real number."
          value={group}
          onChange={setGroup}
          error={!result.ok && result.field === 'group' ? result.message : undefined}
        />
        <Stepper
          label="Seats for your family"
          value={seats}
          onChange={setSeats}
          min={1}
          max={MAX_SEATS_PER_BOOKING}
          unit="seat"
        />
      </form>
      <div className="surface-dark flex flex-col bg-navy-900 p-6 sm:p-8" aria-live="polite">
        <p className="text-xs font-semibold tracking-[0.08em] text-navy-300 uppercase">
          Illustrative, not a quote
        </p>
        {result.ok ? (
          <>
            <p className="mt-4 text-sm text-navy-200">
              {result.breakdown.isSaving
                ? 'You could save about'
                : 'In this example the group fare does not save money'}
            </p>
            {result.breakdown.isSaving ? (
              <p className="mt-1">
                <Money
                  amount={result.breakdown.estimatedSaving}
                  size="xl"
                  className="[&>[data-money]]:text-white"
                />
                <span className="ml-2 text-sm text-navy-200">
                  for {seats === 1 ? '1 seat' : `${seats} seats`}
                </span>
              </p>
            ) : null}
            <dl className="mt-6 space-y-2.5 border-t border-navy-700 pt-5 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-navy-200">Solo fares × {seats}</dt>
                <dd>
                  <Money
                    amount={result.breakdown.individualFareTotal}
                    size="sm"
                    className="[&>[data-money]]:text-white"
                  />
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-navy-200">Group fares × {seats}</dt>
                <dd>
                  <Money
                    amount={result.breakdown.groupFareTotal}
                    size="sm"
                    className="[&>[data-money]]:text-white"
                  />
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-navy-200">
                  Service fee (
                  <Money
                    amount={PLATFORM_FEE_PER_SEAT_PAISE}
                    size="sm"
                    className="[&>[data-money]]:text-navy-200 [&>[data-money]]:font-medium"
                  />{' '}
                  × {seats})
                </dt>
                <dd>
                  <Money
                    amount={result.breakdown.platformFeeTotal}
                    size="sm"
                    className="[&>[data-money]]:text-white"
                  />
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-navy-700 pt-2.5">
                <dt className="font-semibold text-white">Total with the group</dt>
                <dd>
                  <Money
                    amount={result.breakdown.totalPayable}
                    size="md"
                    className="[&>[data-money]]:text-white"
                  />
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="mt-4 text-sm text-navy-200">{result.message} to see the comparison.</p>
        )}
        <p className="mt-auto pt-6 text-xs leading-relaxed text-navy-300">
          Group fares are not guaranteed to be lower than sale fares. Airlines set group prices and
          they can be higher than individual fares. This calculator shows arithmetic on numbers you
          enter.
        </p>
      </div>
    </div>
  );
}
