'use client';

import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { cn } from '@/lib/cn';

/**
 * Passenger stepper (design spec §3.5). The count is an <output> announced politely; buttons are
 * 44px targets labelled with their outcome. Pair with a hidden input via `name` for forms.
 */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 9,
  name,
  label,
  hint,
  unit = 'traveller',
  className,
  size = 'md',
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  name?: string;
  label: string;
  hint?: string;
  unit?: string;
  className?: string;
  size?: 'md' | 'sm';
}) {
  const id = useId();
  const btn =
    'grid shrink-0 place-items-center rounded-full border border-gray-400 bg-white text-navy-900 ' +
    'transition-colors duration-[var(--ft-dur-fast)] hover:bg-gray-50 hover:border-gray-500 ' +
    'disabled:border-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed motion-safe:active:scale-95 ' +
    (size === 'sm' ? 'size-10' : 'size-11');
  return (
    <div
      className={cn('flex items-center justify-between gap-4', className)}
      role="group"
      aria-labelledby={`${id}-label`}
    >
      <div className="min-w-0">
        <div id={`${id}-label`} className="text-sm font-semibold text-navy-900">
          {label}
        </div>
        {hint ? <div className="text-sm text-gray-600">{hint}</div> : null}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={btn}
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Remove one ${unit}`}
        >
          <Minus aria-hidden className="size-4" />
        </button>
        <output
          aria-live="polite"
          aria-atomic="true"
          className="w-8 text-center font-display text-lg font-semibold text-navy-950 tabular-nums"
        >
          {value}
        </output>
        <button
          type="button"
          className={btn}
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Add one ${unit}`}
        >
          <Plus aria-hidden className="size-4" />
        </button>
      </div>
      {name ? <input type="hidden" name={name} value={value} /> : null}
    </div>
  );
}
