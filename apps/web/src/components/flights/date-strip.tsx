import type { CalendarDayDto } from '@ft/contracts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { addDaysIso, moneyText } from '@/lib/format';

const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** First day of a 7-day window around `date`, never before today. */
export function stripStart(date: string, today: string): string {
  const start = addDaysIso(date, -3);
  return start < today ? today : start;
}

/**
 * Seven days around the search date. Each day says what we know: a price someone already checked
 * (green when it is the lowest shown) under the number of direct flights in the schedule. Nothing
 * is estimated, and no price search is spent to draw it.
 */
export function DateStrip({
  days,
  current,
  today,
  hrefFor,
}: {
  days: CalendarDayDto[];
  current: string;
  today: string;
  hrefFor: (date: string) => string;
}) {
  if (days.length === 0) return null;
  const priced = days.flatMap((d) => (d.lowest === null ? [] : [d.lowest]));
  const min = priced.length > 1 ? Math.min(...priced) : null;
  const first = days[0]!.date;
  const prev = addDaysIso(current, -7);
  const next = addDaysIso(current, 7);
  // On a phone only five days fit (no arrows): keep the chosen day in the middle, so the days on
  // either side are always one tap away and the strip never dead-ends on the chosen day.
  const ci = Math.max(
    0,
    days.findIndex((d) => d.date === current),
  );
  const lo = Math.max(0, Math.min(ci - 2, days.length - 5));
  return (
    <nav aria-label="Change the travel date" className="flex items-stretch gap-2">
      <Arrow
        href={first > today ? hrefFor(prev < today ? today : prev) : null}
        label="Earlier dates"
      >
        <ChevronLeft className="size-4" />
      </Arrow>
      <ol className="grid min-w-0 flex-1 grid-cols-5 gap-1.5 sm:grid-cols-7">
        {days.map((d, i) => {
          const on = d.date === current;
          const cheapest = min !== null && d.lowest === min;
          return (
            <li key={d.date} className={cn((i < lo || i >= lo + 5) && 'hidden sm:block')}>
              <Link
                href={hrefFor(d.date)}
                scroll={false}
                aria-current={on ? 'date' : undefined}
                className={cn(
                  'flex h-full flex-col items-center rounded-xl border px-1 py-2 text-center transition-colors',
                  on
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                    : 'border-gray-200 bg-white hover:border-blue-300',
                )}
              >
                <span className={cn('text-xs', on ? 'text-blue-100' : 'text-gray-500')}>
                  {weekday.format(at(d.date))}
                </span>
                <span className="text-sm font-semibold">{dayMonth.format(at(d.date))}</span>
                {/* Same two lines on every day: flights in the schedule, then a checked price. */}
                <span
                  className={cn(
                    'mt-0.5 text-xs whitespace-nowrap',
                    on ? 'text-blue-100' : 'text-gray-500',
                  )}
                >
                  {d.direct === null ? '—' : d.direct === 0 ? 'No direct' : `${d.direct} direct`}
                </span>
                <span
                  className={cn(
                    'text-xs tabular',
                    on
                      ? 'font-semibold text-white'
                      : cheapest
                        ? 'font-semibold text-success-700'
                        : 'font-medium text-gray-800',
                  )}
                >
                  {d.lowest !== null ? moneyText(d.lowest * 100, { round: true }) : '\u00a0'}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      <Arrow href={hrefFor(next)} label="Later dates">
        <ChevronRight className="size-4" />
      </Arrow>
    </nav>
  );
}

function Arrow({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: React.ReactNode;
}) {
  const cls =
    'hidden w-9 shrink-0 place-items-center rounded-xl border border-gray-200 bg-white text-gray-600 sm:grid';
  return href ? (
    <Link
      href={href}
      scroll={false}
      aria-label={label}
      className={cn(cls, 'hover:border-gray-300')}
    >
      {children}
    </Link>
  ) : (
    <span aria-hidden className={cn(cls, 'opacity-40')}>
      {children}
    </span>
  );
}
