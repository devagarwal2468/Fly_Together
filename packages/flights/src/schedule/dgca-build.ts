import type { DgcaRow } from './dgca-parse.js';
import type { ScheduledLeg } from './types.js';
import { addDays, maskOf, minutesOf } from './time.js';

/**
 * Turns parsed DGCA rows into flight legs.
 *
 * DGCA lists every flight twice: as a departure under its origin station and as an arrival under its
 * destination station. Station headings are city names ("Goa", "GOA MOPA"), while rows name the other
 * airport by IATA code. So we (1) learn each heading's code from the rows that point at it, then
 * (2) join each departure with the arrival of the same flight to get the arrival time.
 */

export interface StationCodes {
  /** Heading → IATA code. */
  codes: Map<string, string>;
  /** Headings whose code could not be decided, with the votes seen. */
  unresolved: { station: string; votes: Record<string, number> }[];
}

const flightKey = (r: Pick<DgcaRow, 'airline' | 'number'>): string => `${r.airline} ${r.number}`;
const overlaps = (a: DgcaRow, b: DgcaRow): boolean =>
  a.validFrom <= b.validTo && b.validFrom <= a.validTo;

/**
 * A departure of flight F from heading S to code X, and an arrival of F at heading T from code C,
 * are the same leg when S is C and T is X. Each such pair is a vote "S is C" and "T is X". Flights
 * with several legs under one number add some wrong votes; the clear majority decides, and
 * `overrides` settles headings the data cannot (checked by hand against the PDFs).
 */
export function resolveStationCodes(
  rows: readonly DgcaRow[],
  overrides: Readonly<Record<string, string>> = {},
): StationCodes {
  const arrivals = new Map<string, DgcaRow[]>();
  for (const r of rows) {
    if (r.kind !== 'arrival') continue;
    const k = flightKey(r);
    arrivals.set(k, [...(arrivals.get(k) ?? []), r]);
  }
  const votes = new Map<string, Map<string, number>>();
  const vote = (station: string, code: string): void => {
    const v = votes.get(station) ?? new Map<string, number>();
    v.set(code, (v.get(code) ?? 0) + 1);
    votes.set(station, v);
  };
  for (const d of rows) {
    if (d.kind !== 'departure') continue;
    for (const a of arrivals.get(flightKey(d)) ?? []) {
      if (a.station === d.station || !overlaps(a, d)) continue;
      vote(d.station, a.other);
      vote(a.station, d.other);
    }
  }
  const codes = new Map<string, string>();
  const unresolved: StationCodes['unresolved'] = [];
  const stations = new Set(rows.map((r) => r.station));
  for (const station of stations) {
    const override = overrides[station];
    if (override) {
      codes.set(station, override);
      continue;
    }
    const ranked = [...(votes.get(station) ?? new Map<string, number>())].sort(
      (a, b) => b[1] - a[1],
    );
    const [best, second] = ranked;
    // Require a clear winner: at least 3 votes and twice the runner-up.
    if (best && best[1] >= 3 && (!second || best[1] >= 2 * second[1])) codes.set(station, best[0]);
    else unresolved.push({ station, votes: Object.fromEntries(ranked) });
  }
  return { codes, unresolved };
}

export interface BuildIssue {
  flight: string;
  station: string;
  reason: string;
}

export interface BuildResult {
  legs: ScheduledLeg[];
  issues: BuildIssue[];
}

const DAY_MIN = 24 * 60;
/** Shortest and longest believable block times for one domestic leg, in minutes. */
const MIN_BLOCK = 20;
const MAX_BLOCK = 6 * 60;

/** Shifts a weekday mask (bit 0 = Monday) forward by `days`. */
export function shiftMask(mask: number, days: number): number {
  let out = 0;
  for (let d = 0; d < 7; d += 1) if (mask & (1 << d)) out |= 1 << ((d + days + 7 * 4) % 7);
  return out;
}

const maxDate = (a: string, b: string): string => (a > b ? a : b);
const minDate = (a: string, b: string): string => (a < b ? a : b);

/**
 * Joins departures and arrivals into legs. A leg's weekdays and dates are those of its departure.
 * The arrival may be on the next day (overnight flight): then the arrival row's weekdays and dates
 * are one day later, which is taken into account when matching.
 */
export interface BuildOptions {
  /**
   * Shortest believable block time between two airports, minutes (from their distance). An arrival
   * row that would make a flight faster than this belongs to another rotation of the same flight
   * number, so it is not paired.
   */
  minBlockMin?: (origin: string, destination: string) => number;
}

/**
 * 15 min for taxi, take-off and landing plus the distance at 800 km/h: a generous floor that real
 * Indian schedules stay above (Goa–Hyderabad, 515 km, is filed at 60–65 min).
 */
export function plausibleMinBlock(distanceKm: number): number {
  return Math.round(15 + (distanceKm / 800) * 60);
}

export function buildLegs(
  rows: readonly DgcaRow[],
  codes: ReadonlyMap<string, string>,
  options: BuildOptions = {},
): BuildResult {
  const issues: BuildIssue[] = [];
  const arrivalsAt = new Map<string, DgcaRow[]>();
  for (const r of rows) {
    if (r.kind !== 'arrival') continue;
    const at = codes.get(r.station);
    if (!at) continue;
    const k = `${flightKey(r)}|${r.other}>${at}`;
    arrivalsAt.set(k, [...(arrivalsAt.get(k) ?? []), r]);
  }
  const seen = new Set<string>();
  const legs: ScheduledLeg[] = [];
  for (const d of rows) {
    if (d.kind !== 'departure') continue;
    const origin = codes.get(d.station);
    if (!origin) {
      issues.push({ flight: flightKey(d), station: d.station, reason: 'unknown station code' });
      continue;
    }
    if (origin === d.other) {
      issues.push({ flight: flightKey(d), station: d.station, reason: 'departs to itself' });
      continue;
    }
    const dep = minutesOf(d.time);
    const depMask = maskOf(d.days);
    // For every weekday the departure runs, take the arrival row of the same flight that gives the
    // shortest plausible block time. Choosing per day matters: one flight number often has several
    // rotations a day (IX 2409 BLR→VGA departs 06:50 on Fri/Sat and 12:05 on other days), and
    // pairing a 12:05 departure with the next morning's 08:30 arrival would invent a 20-hour flight.
    const minBlock = Math.max(MIN_BLOCK, options.minBlockMin?.(origin, d.other) ?? 0);
    let tooFast = 0;
    const candidates = (arrivalsAt.get(`${flightKey(d)}|${origin}>${d.other}`) ?? []).flatMap(
      (a) => {
        const arr = minutesOf(a.time);
        const offset = arr > dep ? 0 : 1;
        const duration = arr + offset * DAY_MIN - dep;
        const from = maxDate(d.validFrom, addDays(a.validFrom, -offset));
        const to = minDate(d.validTo, addDays(a.validTo, -offset));
        const mask = depMask & shiftMask(maskOf(a.days), -offset);
        const fits = duration <= MAX_BLOCK && mask && from <= to;
        if (fits && duration < minBlock) tooFast += 1;
        return fits && duration >= minBlock ? [{ a, duration, from, to, mask }] : [];
      },
    );
    // A candidate loses a weekday only to a strictly shorter candidate that runs on that weekday
    // over at least its whole date range. Candidates that split the season into date ranges (an
    // aircraft change, the last day of the season) therefore all survive on their own dates.
    const chosen = new Map<(typeof candidates)[number], number>();
    for (const c of candidates) {
      let mask = 0;
      for (let bit = 0; bit < 7; bit += 1) {
        if (!(c.mask & (1 << bit))) continue;
        const beaten = candidates.some(
          (o) =>
            o !== c &&
            o.mask & (1 << bit) &&
            o.duration < c.duration &&
            o.from <= c.from &&
            o.to >= c.to,
        );
        if (!beaten) mask |= 1 << bit;
      }
      if (mask) chosen.set(c, mask);
    }
    const matched = chosen.size > 0;
    for (const [c, mask] of chosen) {
      const leg: ScheduledLeg = {
        airline: d.airline,
        number: d.number,
        origin,
        destination: d.other,
        departure: d.time,
        durationMin: c.duration,
        days: mask,
        validFrom: c.from,
        validTo: c.to,
        aircraft: d.aircraft,
      };
      const key = JSON.stringify(leg);
      if (!seen.has(key)) {
        seen.add(key);
        legs.push(leg);
      }
    }
    if (!matched)
      issues.push({
        flight: flightKey(d),
        station: d.station,
        reason: tooFast ? 'only arrival times faster than possible' : 'no arrival row',
      });
  }
  legs.sort(
    (a, b) =>
      a.origin.localeCompare(b.origin) ||
      a.departure.localeCompare(b.departure) ||
      a.airline.localeCompare(b.airline) ||
      a.number.localeCompare(b.number) ||
      a.validFrom.localeCompare(b.validFrom),
  );
  return { legs, issues };
}
