import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import { parseCodes } from './places';

export interface ParsedSearch {
  /** IATA codes, comma-separated when a city has several airports ("GOI,GOX"). */
  from: string | null;
  to: string | null;
  date: string | null;
  returnDate: string | null;
  /** Which way the results show on a return trip: out (the default) or back. */
  leg: 'out' | 'back';
  seats: number;
  tolerance: number;
  errors: string[];
  /** True when nothing was submitted (show the empty search form). */
  empty: boolean;
}

const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const isDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** Parses /search query parameters defensively; never throws on user-edited URLs. */
export function parseSearchParams(sp: Record<string, string | string[] | undefined>): ParsedSearch {
  const rawFrom = first(sp.from);
  const rawTo = first(sp.to);
  const rawDate = first(sp.date);
  const errors: string[] = [];
  const from = parseCodes(rawFrom);
  const to = parseCodes(rawTo);
  if (rawFrom && !from) errors.push(`We couldn't find the airport "${rawFrom}".`);
  if (rawTo && !to) errors.push(`We couldn't find the airport "${rawTo}".`);
  if (from && to && from === to) errors.push('From and To must be different places.');
  const date = rawDate && isDate(rawDate) ? rawDate : null;
  if (rawDate && !date) errors.push('The travel date is not valid.');
  const rawReturn = first(sp.returnDate);
  let returnDate = rawReturn && isDate(rawReturn) ? rawReturn : null;
  if (rawReturn && !returnDate) errors.push('The return date is not valid.');
  if (returnDate && date && returnDate < date) {
    errors.push('The return date must be on or after the travel date.');
    returnDate = null;
  }
  const leg = returnDate && first(sp.leg) === 'back' ? 'back' : 'out';
  const seatsNum = Number(first(sp.seats) ?? '1');
  const seats = Number.isInteger(seatsNum)
    ? Math.min(Math.max(seatsNum, 1), MAX_SEATS_PER_BOOKING)
    : 1;
  const tolNum = Number(first(sp.tolerance) ?? first(sp.toleranceDays) ?? '0');
  const tolerance = Number.isInteger(tolNum) ? Math.min(Math.max(tolNum, 0), 3) : 0;
  const empty = !rawFrom && !rawTo && !rawDate;
  if (!empty && (!from || !to || !date) && errors.length === 0)
    errors.push('Choose From, To and a travel date.');
  return { from, to, date, returnDate, leg, seats, tolerance, errors, empty };
}

export function searchHref(p: {
  from: string;
  to: string;
  date: string;
  seats: number;
  tolerance: number;
  returnDate?: string | null;
}) {
  const q = new URLSearchParams({
    from: p.from,
    to: p.to,
    date: p.date,
    seats: String(p.seats),
    tolerance: String(p.tolerance),
  });
  if (p.returnDate) q.set('returnDate', p.returnDate);
  return `/search?${q.toString()}`;
}
