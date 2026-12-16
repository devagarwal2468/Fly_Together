import type { CalendarDayDto } from '@ft/contracts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { moneyText } from '@/lib/format';

/** "2027-01" → true. Months only, so "2027-13" is not one. */
export const isMonth = (s: string | undefined | null): s is string =>
  !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** The month before or after `month` ("2027-01", -1 → "2026-12"). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * The month as weeks of seven, Monday first (as Indian calendars print it). Days outside the month
 * are null, so every week has exactly seven cells.
 */
export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday = 0
  const n = daysInMonth(month);
  const cells: (string | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

const monthName = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A whole month: on each day, the direct flights in the published schedule and a price someone
 * already checked (the lowest of the month in green). Like the date strip, it estimates nothing and
 * spends no price search, so it is safe to page through months.
 */
export function MonthCalendar({
  month,
  days,
  current,
  floor,
  last,
  hrefFor,
  monthHref,
}: {
  month: string;
  days: CalendarDayDto[];
  current: string;
  /** No day before this (today, or the outbound date on the way back). */
  floor: string;
  /** No month after this one. */
  last: string;
  hrefFor: (date: string) => string;
  monthHref: (month: string) => string;
}) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const priced = days.flatMap((d) => (d.lowest === null ? [] : [d.lowest]));
  const min = priced.length > 1 ? Math.min(...priced) : null;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const canPrev = prev >= floor.slice(0, 7);
  const canNext = next <= last;
  const nav = 'grid size-9 place-items-center rounded-full border border-gray-200 text-gray-600';
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        {canPrev ? (
          <Link
            href={monthHref(prev)}
            scroll={false}
            aria-label="Previous month"
            className={cn(nav, 'hover:border-gray-300')}
          >
            <ChevronLeft className="size-4" />
          </Link>
        ) : (
          <span aria-hidden className={cn(nav, 'opacity-40')}>
            <ChevronLeft className="size-4" />
          </span>
        )}
        <h3 className="font-semibold text-gray-900" aria-live="polite">
          {monthName.format(new Date(`${month}-01T00:00:00Z`))}
        </h3>
        {canNext ? (
          <Link
            href={monthHref(next)}
            scroll={false}
            aria-label="Next month"
            className={cn(nav, 'hover:border-gray-300')}
          >
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span aria-hidden className={cn(nav, 'opacity-40')}>
            <ChevronRight className="size-4" />
          </span>
        )}
      </div>
      <table className="w-full table-fixed border-separate border-spacing-1 text-center">
        <thead>
          <tr>
            {WEEKDAYS.map((w) => (
              <th key={w} scope="col" className="pb-1 text-xs font-medium text-gray-500">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week, wi) => (
            <tr key={wi}>
              {week.map((date, di) => {
                if (!date) return <td key={di} />;
                const d = byDate.get(date);
                const day = Number(date.slice(8));
                const past = date < floor;
                const on = date === current;
                const cheapest = min !== null && d?.lowest === min;
                const body = (
                  <>
                    <span className="block text-sm font-semibold">{day}</span>
                    <span
                      className={cn(
                        'block text-[11px] leading-tight tabular',
                        on ? 'text-blue-100' : 'text-gray-500',
                      )}
                    >
                      {past || !d || d.direct === null ? ' ' : d.direct}
                    </span>
                    <span
                      className={cn(
                        'block truncate text-[11px] leading-tight tabular',
                        on
                          ? 'font-semibold text-white'
                          : cheapest
                            ? 'font-semibold text-success-700'
                            : 'font-medium text-gray-800',
                      )}
                    >
                      {!past && d?.lowest != null
                        ? moneyText(d.lowest * 100, { round: true })
                        : ' '}
                    </span>
                  </>
                );
                return (
                  <td key={di} className="p-0">
                    {past ? (
                      <span className="block rounded-lg px-0.5 py-1.5 text-gray-300">{body}</span>
                    ) : (
                      <Link
                        href={hrefFor(date)}
                        scroll={false}
                        aria-current={on ? 'date' : undefined}
                        aria-label={`${day} ${monthName.format(new Date(`${month}-01T00:00:00Z`))}${
                          d?.direct != null ? `, ${d.direct} direct` : ''
                        }${d?.lowest != null ? `, ${moneyText(d.lowest * 100, { round: true })}` : ''}`}
                        className={cn(
                          'block rounded-lg border px-0.5 py-1.5 transition-colors',
                          on
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-transparent text-gray-900 hover:border-blue-300 hover:bg-blue-50/50',
                        )}
                      >
                        {body}
                      </Link>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-gray-500">
        Under each date: direct flights in the published schedule, then a price we already checked
        (lowest of the month in green). Open a day to check today&apos;s price.
      </p>
    </div>
  );
}
