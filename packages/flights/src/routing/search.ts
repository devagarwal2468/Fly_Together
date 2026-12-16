import { distanceKm } from '../geo.js';
import type { ScheduledLeg } from '../schedule/types.js';
import { Timetable, type DatedLeg } from './timetable.js';

/**
 * Connection search over a published schedule.
 *
 * The method is round-based, after RAPTOR (Delling, Pajor & Werneck, "Round-Based Public Transit
 * Routing", Transportation Science 49(3), 2015): round k finds every journey with exactly k flights.
 * Each airport keeps a Pareto set ("bag") of partial journeys, so a journey survives only if no other
 * one leaves the origin at the same time or later, reaches that airport at the same time or earlier,
 * with no more flights and no worse ticketing. That is the range-query variant: in one pass it finds,
 * for every departure time of the day, the earliest arrival with 0, 1 or 2 stops, without listing
 * the (far larger) set of all possible combinations.
 */

export type ConnectionKind = 'through' | 'same-airline' | 'self-transfer';

export interface Connection {
  airport: string;
  /** Minutes on the ground. */
  waitMin: number;
  kind: ConnectionKind;
}

export interface Itinerary {
  legs: DatedLeg[];
  /** Minutes from 00:00 on the search date (IST). */
  departure: number;
  arrival: number;
  durationMin: number;
  stops: number;
  connections: Connection[];
  airlines: string[];
  /** At least one change between airlines: separate tickets, bags collected and checked in again. */
  selfTransfer: boolean;
  /** Arrives on a later calendar day than it leaves. */
  arrivesNextDay: boolean;
  /** Flown distance (sum of legs), km. */
  distanceKm: number;
}

export interface MinimumConnection {
  /** Same flight number continuing (passengers stay on board or re-board): minutes. */
  through: number;
  /** Change of plane within one airline. */
  sameAirline: number;
  /** Change of airline: a self-transfer with bags collected and checked in again. */
  otherAirline: number;
}

/**
 * Not airline rules: conservative planning margins. IndiGo and Air India publish minimum connection
 * times per airport for journeys on one ticket; we do not have those, and a journey here may be two
 * separate bookings, so we leave more time than the airlines' minimums. Tunable per search.
 */
export const DEFAULT_MIN_CONNECTION: MinimumConnection = {
  through: 0,
  sameAirline: 75,
  otherAirline: 180,
};

export interface SearchOptions {
  origins: readonly string[];
  destinations: readonly string[];
  /** ISO date of departure (IST). */
  date: string;
  /** 0, 1 or 2 stops. */
  maxStops?: number;
  minConnection?: MinimumConnection;
  /**
   * Longest journey, departure to arrival, in minutes (default 24 h). This is a cap on the whole
   * journey rather than on each wait on purpose: a journey that leaves later and arrives earlier
   * than another is also shorter, so the cap never removes a journey while keeping one it beat.
   * A per-wait cap would: the earlier arrival's waiting window closes earlier too, so it could
   * hide a valid connection behind one that cannot make it (found by the brute-force test).
   */
  maxJourneyMin?: number;
  /** Airport coordinates, for the detour limit. */
  locate: (code: string) => { lat: number; lon: number } | undefined;
  /**
   * Detour limit: flown distance may be at most `ratio` times the great-circle distance plus
   * `slackKm`. Stops a Goa→Hyderabad search from routing via Guwahati.
   */
  detour?: { ratio: number; slackKm: number };
  /** Most itineraries returned. */
  limit?: number;
}

interface Label {
  airport: string;
  firstDep: number;
  arr: number;
  path: DatedLeg[];
  self: boolean;
  km: number;
}

/**
 * Whether partial journey `a` makes `b` pointless at the same airport. Times alone are not enough:
 * the time needed for the next connection depends on the flight each arrived on (0 min to stay on
 * the same flight number, `sameAirline` to change plane, `otherAirline` to change airline), and
 * changing airline makes the journey a self-transfer. So `a` must be able to catch every next
 * flight `b` can, with no worse ticketing:
 * - same flight: earlier or equal arrival is enough;
 * - same airline, other flight: `b` might stay on board (0 min) where `a` needs `sameAirline`;
 * - other airline: `a` would turn any of `b`'s same-airline continuations into a self-transfer, so
 *   only a `b` that is already a self-transfer can be dominated, and `a` needs `otherAirline` where
 *   `b` might need 0.
 */
function dominates(a: Label, b: Label, mct: MinimumConnection): boolean {
  if (a.firstDep < b.firstDep || a.path.length > b.path.length || (a.self && !b.self)) return false;
  const la = (a.path[a.path.length - 1] as DatedLeg).leg;
  const lb = (b.path[b.path.length - 1] as DatedLeg).leg;
  if (la.airline === lb.airline) {
    return la.number === lb.number
      ? a.arr <= b.arr
      : a.arr + mct.sameAirline - mct.through <= b.arr;
  }
  return b.self && a.arr + mct.otherAirline - mct.through <= b.arr;
}

/** Adds `l` to `bag` unless something there dominates it; drops what `l` dominates. */
function insert(bag: Label[], l: Label, mct: MinimumConnection): boolean {
  if (bag.some((o) => dominates(o, l, mct))) return false;
  for (let i = bag.length - 1; i >= 0; i -= 1) {
    if (dominates(l, bag[i] as Label, mct)) bag.splice(i, 1);
  }
  bag.push(l);
  return true;
}

export function connectionKind(a: ScheduledLeg, b: ScheduledLeg): ConnectionKind {
  if (a.airline === b.airline && a.number === b.number) return 'through';
  return a.airline === b.airline ? 'same-airline' : 'self-transfer';
}

export function searchItineraries(legs: readonly ScheduledLeg[], o: SearchOptions): Itinerary[] {
  const maxStops = Math.max(0, Math.min(2, o.maxStops ?? 2));
  const mct = o.minConnection ?? DEFAULT_MIN_CONNECTION;
  const maxJourney = o.maxJourneyMin ?? 24 * 60;
  const detour = o.detour ?? { ratio: 1.8, slackKm: 300 };
  const origins = new Set(o.origins);
  const targets = new Set(o.destinations);
  // The day of travel plus the next one, for evening departures that connect after midnight.
  const tt = new Timetable(legs, o.date, 2);

  const dist = (a: string, b: string): number => {
    const pa = o.locate(a);
    const pb = o.locate(b);
    return pa && pb ? distanceKm(pa, pb) : 0;
  };
  // Shortest great-circle distance from any origin to any destination, and from a point to the
  // nearest destination: the detour test is "flown so far + still to go (as the crow flies)".
  const direct = Math.min(...[...origins].flatMap((a) => [...targets].map((b) => dist(a, b))));
  const budget = direct * detour.ratio + detour.slackKm;
  const toGo = new Map<string, number>();
  const remaining = (a: string): number => {
    let v = toGo.get(a);
    if (v === undefined) {
      v = Math.min(...[...targets].map((t) => dist(a, t)));
      toGo.set(a, v);
    }
    return v;
  };

  const bags = new Map<string, Label[]>();
  const bagAt = (a: string): Label[] => {
    let b = bags.get(a);
    if (!b) {
      b = [];
      bags.set(a, b);
    }
    return b;
  };
  const found: Label[] = [];
  const directs: Label[] = [];

  // Round 1: every flight leaving an origin on the search date.
  let frontier: Label[] = [];
  for (const origin of origins) {
    for (const d of tt.departures(origin, 0, 1439)) {
      if (origins.has(d.leg.destination)) continue;
      const km = dist(d.leg.origin, d.leg.destination);
      const l: Label = {
        airport: d.leg.destination,
        firstDep: d.dep,
        arr: d.arr,
        path: [d],
        self: false,
        km,
      };
      if (targets.has(l.airport)) {
        directs.push(l);
        continue;
      }
      if (maxStops === 0 || km + remaining(l.airport) > budget) continue;
      if (insert(bagAt(l.airport), l, mct)) frontier.push(l);
    }
  }

  const beatenAtTarget = (l: Label): boolean =>
    [...directs, ...found].some(
      (f) => f.firstDep >= l.firstDep && f.arr <= l.arr && (!f.self || l.self),
    );

  for (let round = 2; round <= maxStops + 1 && frontier.length; round += 1) {
    const next: Label[] = [];
    for (const l of frontier) {
      // A later label may have displaced this one from its bag since it was queued.
      if (!bagAt(l.airport).includes(l) || beatenAtTarget(l)) continue;
      const last = l.path[l.path.length - 1] as DatedLeg;
      const visited = new Set(l.path.map((p) => p.leg.origin));
      for (const d of tt.departures(l.airport, l.arr, l.firstDep + maxJourney)) {
        const kind = connectionKind(last.leg, d.leg);
        const need =
          kind === 'through'
            ? mct.through
            : kind === 'same-airline'
              ? mct.sameAirline
              : mct.otherAirline;
        if (d.dep - l.arr < need) continue;
        const to = d.leg.destination;
        if (visited.has(to) || origins.has(to) || d.arr - l.firstDep > maxJourney) continue;
        const km = l.km + dist(d.leg.origin, to);
        if (km + remaining(to) > budget) continue;
        const nl: Label = {
          airport: to,
          firstDep: l.firstDep,
          arr: d.arr,
          path: [...l.path, d],
          self: l.self || kind === 'self-transfer',
          km,
        };
        if (targets.has(to)) {
          if (!beatenAtTarget(nl)) {
            for (let i = found.length - 1; i >= 0; i -= 1) {
              const f = found[i] as Label;
              if (
                nl.firstDep >= f.firstDep &&
                nl.arr <= f.arr &&
                (!nl.self || f.self) &&
                nl.path.length <= f.path.length
              ) {
                found.splice(i, 1);
              }
            }
            found.push(nl);
          }
          continue;
        }
        if (round <= maxStops && insert(bagAt(to), nl, mct)) next.push(nl);
      }
    }
    frontier = next;
  }

  const itineraries = [...directs, ...found].map(toItinerary);
  return rank(itineraries).slice(0, o.limit ?? 60);
}

function toItinerary(l: Label): Itinerary {
  const connections: Connection[] = [];
  for (let i = 1; i < l.path.length; i += 1) {
    const a = l.path[i - 1] as DatedLeg;
    const b = l.path[i] as DatedLeg;
    connections.push({
      airport: b.leg.origin,
      waitMin: b.dep - a.arr,
      kind: connectionKind(a.leg, b.leg),
    });
  }
  const first = l.path[0] as DatedLeg;
  return {
    legs: l.path,
    departure: first.dep,
    arrival: l.arr,
    durationMin: l.arr - first.dep,
    stops: l.path.length - 1,
    connections,
    airlines: [...new Set(l.path.map((p) => p.leg.airline))],
    selfTransfer: l.self,
    arrivesNextDay: Math.floor(l.arr / 1440) > Math.floor(first.dep / 1440),
    distanceKm: Math.round(l.km),
  };
}

/**
 * "Best" order, documented so it can be explained to travellers: total time, plus an hour for each
 * stop and another hour if any change is a self-transfer (two tickets, bags checked in again).
 * Ties go to the earlier departure.
 */
export function bestScore(i: Itinerary): number {
  return i.durationMin + 60 * i.stops + (i.selfTransfer ? 60 : 0);
}

export function rank(list: Itinerary[]): Itinerary[] {
  return [...list].sort((a, b) => bestScore(a) - bestScore(b) || a.departure - b.departure);
}

export type SortKey = 'best' | 'fastest' | 'earliest' | 'departure' | 'fewest-stops';

export function sortItineraries(list: readonly Itinerary[], key: SortKey): Itinerary[] {
  const by: Record<SortKey, (a: Itinerary, b: Itinerary) => number> = {
    best: (a, b) => bestScore(a) - bestScore(b) || a.departure - b.departure,
    fastest: (a, b) => a.durationMin - b.durationMin || a.departure - b.departure,
    earliest: (a, b) => a.arrival - b.arrival || b.departure - a.departure,
    departure: (a, b) => a.departure - b.departure || a.arrival - b.arrival,
    'fewest-stops': (a, b) => a.stops - b.stops || a.durationMin - b.durationMin,
  };
  return [...list].sort(by[key]);
}
