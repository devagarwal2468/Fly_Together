import { formatINR } from '@ft/domain';

/** All user-facing dates and times are shown in India Standard Time. */
export const TIME_ZONE = 'Asia/Kolkata';
const LOCALE = 'en-IN';

const yearFmt = new Intl.DateTimeFormat(LOCALE, { year: 'numeric', timeZone: TIME_ZONE });
const dayFmt = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: TIME_ZONE,
});
const timeFmt = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});
const shortFmt = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  timeZone: TIME_ZONE,
});
const longDateFmt = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

function parseInstant(value: string | Date): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A travel date (YYYY-MM-DD) is a calendar day; anchor it to midnight IST. */
export function parseTravelDate(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  return parseInstant(`${isoDate}T00:00:00+05:30`);
}

const yearOf = (d: Date) => yearFmt.format(d);

/** "Tue, 27 Oct" — the year is added only when it differs from the current year. */
export function formatTravelDate(isoDate: string, now: Date = new Date()): string {
  const d = parseTravelDate(isoDate);
  if (!d) return isoDate;
  const base = dayFmt.format(d);
  return yearOf(d) === yearOf(now) ? base : `${base} ${yearOf(d)}`;
}

/** "Tuesday, 27 October 2026" for screen-reader labels and detail headers. */
export function formatTravelDateLong(isoDate: string): string {
  const d = parseTravelDate(isoDate);
  return d ? longDateFmt.format(d) : isoDate;
}

/** "Fri, 16 Oct, 23:59 IST" for deadlines and validity times. */
export function formatDeadline(iso: string | Date, now: Date = new Date()): string {
  const d = parseInstant(iso);
  if (!d) return String(iso);
  const day = dayFmt.format(d);
  const withYear = yearOf(d) === yearOf(now) ? day : `${day} ${yearOf(d)}`;
  return `${withYear}, ${timeFmt.format(d)} IST`;
}

/** "27 Oct, 14:05" for dense tables (IST). */
export function formatShortDateTime(iso: string | Date): string {
  const d = parseInstant(iso);
  if (!d) return String(iso);
  return `${shortFmt.format(d)}, ${timeFmt.format(d)}`;
}

/** "14:05" in IST. */
export function formatTimeOfDay(iso: string | Date): string {
  const d = parseInstant(iso);
  return d ? timeFmt.format(d) : '';
}

const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** "yesterday", "5 minutes ago", "now". */
export function formatRelativeTime(iso: string | Date, now: Date = new Date()): string {
  const d = parseInstant(iso);
  if (!d) return '';
  const seconds = Math.round((d.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return 'now';
  for (const [unit, size] of UNITS) {
    if (abs >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(Math.round(seconds / 60), 'minute');
}

const compact = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 });
/** "12.5L", "84K" — admin KPIs only. */
export function formatCompactNumber(n: number): string {
  return compact.format(n);
}

const plain = new Intl.NumberFormat(LOCALE);
export function formatCount(n: number): string {
  return plain.format(n);
}

/**
 * Text form of an amount in paise, for places where a component cannot be used (aria labels,
 * option text). Visible amounts must render through <Money>.
 */
export function moneyText(paise: number, opts: { round?: boolean } = {}): string {
  const value = opts.round ? Math.round(paise / 100) * 100 : paise;
  return formatINR(value);
}

/** Parses a rupee amount typed by a person ("₹12,000", "4599.50") into integer paise. */
export function parseRupeesToPaise(input: string | null | undefined): number | null {
  if (input == null) return null;
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Paise to a plain rupee string for prefilling inputs ("18000", "4599.5"). */
export function paiseToRupeeInput(paise: number | null | undefined): string {
  if (paise == null) return '';
  return String(paise / 100);
}

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/** Today's calendar date in IST as YYYY-MM-DD (earliest selectable travel date). */
export function todayIst(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

/** Adds whole days to an ISO date ("2026-12-15" + 14 -> "2026-12-29"), calendar-exact. */
export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
