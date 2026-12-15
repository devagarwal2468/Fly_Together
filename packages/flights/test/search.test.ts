import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MIN_CONNECTION,
  Timetable,
  connectionKind,
  searchItineraries,
  sortItineraries,
  type DatedLeg,
  type Itinerary,
  type ScheduledLeg,
} from '../src/index.js';

const DATE = '2027-01-20'; // a Wednesday

const leg = (
  airline: string,
  number: string,
  origin: string,
  destination: string,
  departure: string,
  durationMin: number,
  extra: Partial<ScheduledLeg> = {},
): ScheduledLeg => ({
  airline,
  number,
  origin,
  destination,
  departure,
  durationMin,
  days: 0b1111111,
  validFrom: '2026-10-25',
  validTo: '2027-03-27',
  aircraft: 'A 320',
  ...extra,
});

// Rough positions so the detour limit has something to measure (degrees).
const PLACES: Record<string, { lat: number; lon: number }> = {
  GOI: { lat: 15.38, lon: 73.83 },
  HYD: { lat: 17.24, lon: 78.43 },
  BOM: { lat: 19.09, lon: 72.87 },
  BLR: { lat: 13.2, lon: 77.71 },
  GAU: { lat: 26.11, lon: 91.59 },
  DEL: { lat: 28.56, lon: 77.1 },
};
const locate = (c: string) => PLACES[c];
const search = (legs: ScheduledLeg[], from: string[], to: string[], extra = {}) =>
  searchItineraries(legs, { origins: from, destinations: to, date: DATE, locate, ...extra });
const flights = (i: Itinerary) => i.legs.map((l) => `${l.leg.airline}${l.leg.number}`).join('+');

describe('searchItineraries', () => {
  it('returns every direct flight of the day, best first', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'HYD', '07:15', 65),
      leg('6E', '2', 'GOI', 'HYD', '13:35', 55),
      leg('IX', '3', 'GOI', 'HYD', '23:05', 65),
    ];
    const r = search(legs, ['GOI'], ['HYD']);
    expect(r.map(flights)).toEqual(['6E2', '6E1', 'IX3']);
    expect(r.every((i) => i.stops === 0 && !i.selfTransfer)).toBe(true);
    expect(r[2]?.arrivesNextDay).toBe(true);
  });

  it('respects the weekdays and dates a leg runs on', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'HYD', '07:15', 65, { days: 0b0000100 }), // Wednesday only
      leg('6E', '2', 'GOI', 'HYD', '09:15', 65, { days: 0b0000001 }), // Monday only
      leg('6E', '3', 'GOI', 'HYD', '11:15', 65, { validTo: '2027-01-19' }),
    ];
    expect(search(legs, ['GOI'], ['HYD']).map(flights)).toEqual(['6E1']);
  });

  it('finds a connection when there is no direct flight, keeping the minimum connection time', () => {
    const legs = [
      leg('6E', '10', 'GOI', 'BOM', '08:00', 60), // arrives 09:00
      leg('6E', '11', 'BOM', 'DEL', '10:00', 120), // 60 min later: too tight for 75
      leg('6E', '12', 'BOM', 'DEL', '10:15', 120), // exactly 75 min: allowed
    ];
    const r = search(legs, ['GOI'], ['DEL']);
    expect(r.map(flights)).toEqual(['6E10+6E12']);
    expect(r[0]?.connections).toEqual([{ airport: 'BOM', waitMin: 75, kind: 'same-airline' }]);
  });

  it('marks a change of airline as a self-transfer and needs more time for it', () => {
    const legs = [
      leg('6E', '10', 'GOI', 'BOM', '08:00', 60), // 09:00
      leg('AI', '20', 'BOM', 'DEL', '11:00', 120), // 120 min: not enough for a self-transfer
      leg('AI', '21', 'BOM', 'DEL', '12:00', 120), // 180 min: enough
    ];
    const r = search(legs, ['GOI'], ['DEL']);
    expect(r.map(flights)).toEqual(['6E10+AI21']);
    expect(r[0]?.selfTransfer).toBe(true);
    expect(r[0]?.connections[0]?.kind).toBe('self-transfer');
  });

  it('lets a through flight (same number) continue with no minimum connection', () => {
    const legs = [
      leg('6E', '7', 'GOI', 'BOM', '08:00', 60), // 09:00
      leg('6E', '7', 'BOM', 'DEL', '09:40', 120),
    ];
    const r = search(legs, ['GOI'], ['DEL']);
    expect(r.map(flights)).toEqual(['6E7+6E7']);
    expect(r[0]?.connections[0]).toEqual({ airport: 'BOM', waitMin: 40, kind: 'through' });
  });

  it('connects past midnight into the next day and caps the whole journey', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'BOM', '22:00', 60), // 23:00
      leg('6E', '2', 'BOM', 'DEL', '01:00', 120), // next day 01:00 → 03:00 (5 h journey)
      leg('6E', '3', 'GOI', 'BLR', '06:00', 60), // 07:00
      leg('6E', '4', 'BLR', 'DEL', '20:00', 150), // → 22:30, a 16.5 h journey
    ];
    const r = search(legs, ['GOI'], ['DEL'], { detour: { ratio: 20, slackKm: 0 } });
    expect(r.map(flights).sort()).toEqual(['6E1+6E2', '6E3+6E4']);
    expect(r.find((i) => flights(i) === '6E1+6E2')?.arrivesNextDay).toBe(true);
    const capped = search(legs, ['GOI'], ['DEL'], {
      detour: { ratio: 20, slackKm: 0 },
      maxJourneyMin: 12 * 60,
    });
    expect(capped.map(flights)).toEqual(['6E1+6E2']);
  });

  it('does not route far out of the way (detour limit)', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'GAU', '06:00', 200),
      leg('6E', '2', 'GAU', 'HYD', '11:00', 180),
    ];
    expect(search(legs, ['GOI'], ['HYD'])).toEqual([]);
    expect(search(legs, ['GOI'], ['HYD'], { detour: { ratio: 20, slackKm: 0 } })).toHaveLength(1);
  });

  it('honours maxStops', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'BOM', '06:00', 60),
      leg('6E', '2', 'BOM', 'BLR', '08:15', 90), // 75 min after 07:00, arrives 09:45
      leg('6E', '3', 'BLR', 'HYD', '11:00', 60),
    ];
    const wide = { detour: { ratio: 20, slackKm: 0 } };
    expect(search(legs, ['GOI'], ['HYD'], wide).map((i) => i.stops)).toEqual([2]);
    expect(search(legs, ['GOI'], ['HYD'], { ...wide, maxStops: 1 })).toEqual([]);
  });

  it('searches several airports of a city at once (Goa = GOI + GOX)', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'HYD', '07:15', 65),
      leg('IX', '2', 'GOX', 'HYD', '13:10', 70),
    ];
    expect(search(legs, ['GOI', 'GOX'], ['HYD']).map(flights).sort()).toEqual(['6E1', 'IX2']);
  });

  it('drops a connection that leaves earlier and arrives later than another', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'BOM', '06:00', 60), // 07:00
      leg('6E', '2', 'BOM', 'DEL', '09:00', 120), // GOI 06:00 → DEL 11:00
      leg('6E', '3', 'GOI', 'BOM', '07:00', 30), // 07:30
      leg('6E', '4', 'BOM', 'DEL', '08:45', 120), // GOI 07:00 → DEL 10:45: better on both counts
    ];
    expect(search(legs, ['GOI'], ['DEL']).map(flights)).toEqual(['6E3+6E4']);
  });
});

describe('sortItineraries', () => {
  it('orders by each key', () => {
    const legs = [
      leg('6E', '1', 'GOI', 'DEL', '06:00', 160),
      leg('6E', '2', 'GOI', 'DEL', '12:00', 150),
      leg('6E', '3', 'GOI', 'BOM', '04:00', 60), // 05:00
      leg('6E', '4', 'BOM', 'DEL', '06:15', 120), // arrives 08:15, earliest
    ];
    const all = search(legs, ['GOI'], ['DEL']);
    expect(sortItineraries(all, 'fastest').map(flights)[0]).toBe('6E2');
    expect(sortItineraries(all, 'earliest').map(flights)[0]).toBe('6E3+6E4');
    expect(sortItineraries(all, 'departure').map(flights)[0]).toBe('6E3+6E4');
    expect(sortItineraries(all, 'fewest-stops').map(flights)[0]).toBe('6E2');
  });
});

/**
 * Exhaustive check against brute force: on random small networks, list every valid journey of up
 * to three flights, keep the Pareto-optimal ones (later departure, earlier arrival, fewer flights,
 * no self-transfer), and compare with the search. Direct flights are always all listed.
 */
describe('searchItineraries matches brute force on random networks', () => {
  const AIRPORTS = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF'];
  const AIRLINES = ['XA', 'XB', 'XC'];

  function random(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function network(seed: number): ScheduledLeg[] {
    const rnd = random(seed);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
    const legs: ScheduledLeg[] = [];
    const n = 25 + Math.floor(rnd() * 30);
    for (let i = 0; i < n; i += 1) {
      const o = pick(AIRPORTS);
      let d = pick(AIRPORTS);
      while (d === o) d = pick(AIRPORTS);
      const mins = Math.floor(rnd() * 288) * 5;
      const hh = String(Math.floor(mins / 60)).padStart(2, '0');
      const mm = String(mins % 60).padStart(2, '0');
      legs.push(
        leg(
          pick(AIRLINES),
          String(100 + Math.floor(rnd() * 8)),
          o,
          d,
          `${hh}:${mm}`,
          30 + Math.floor(rnd() * 36) * 5,
        ),
      );
    }
    return legs;
  }

  interface J {
    path: DatedLeg[];
    self: boolean;
  }

  function bruteForce(legs: ScheduledLeg[], from: string, to: string): J[] {
    const tt = new Timetable(legs, DATE, 2);
    const out: J[] = [];
    const extend = (j: J): void => {
      const last = j.path[j.path.length - 1] as DatedLeg;
      if (last.leg.destination === to) {
        out.push(j);
        return;
      }
      if (j.path.length === 3) return;
      const visited = new Set(j.path.map((p) => p.leg.origin));
      const start = (j.path[0] as DatedLeg).dep;
      for (const d of tt.departures(last.leg.destination, last.arr, start + 24 * 60)) {
        if (d.arr - start > 24 * 60) continue;
        const kind = connectionKind(last.leg, d.leg);
        const need =
          kind === 'through'
            ? DEFAULT_MIN_CONNECTION.through
            : kind === 'same-airline'
              ? DEFAULT_MIN_CONNECTION.sameAirline
              : DEFAULT_MIN_CONNECTION.otherAirline;
        if (d.dep - last.arr < need || visited.has(d.leg.destination) || d.leg.destination === from)
          continue;
        extend({ path: [...j.path, d], self: j.self || kind === 'self-transfer' });
      }
    };
    for (const d of tt.departures(from, 0, 1439)) {
      if (d.leg.destination === from) continue;
      extend({ path: [d], self: false });
    }
    const dep = (j: J) => (j.path[0] as DatedLeg).dep;
    const arr = (j: J) => (j.path[j.path.length - 1] as DatedLeg).arr;
    return out.filter(
      (j) =>
        j.path.length === 1 ||
        !out.some(
          (o) =>
            o !== j &&
            dep(o) >= dep(j) &&
            arr(o) <= arr(j) &&
            o.path.length <= j.path.length &&
            (!o.self || j.self) &&
            (dep(o) > dep(j) ||
              arr(o) < arr(j) ||
              o.path.length < j.path.length ||
              (!o.self && j.self)),
        ),
    );
  }

  const key = (dep: number, arr: number, legs: number, self: boolean) =>
    `${dep}-${arr}-${legs}-${self}`;

  it('on 300 random networks and every origin/destination pair', () => {
    let compared = 0;
    let withConnections = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const legs = network(seed);
      for (const from of AIRPORTS) {
        for (const to of AIRPORTS) {
          if (from === to) continue;
          const got = searchItineraries(legs, {
            origins: [from],
            destinations: [to],
            date: DATE,
            locate: () => undefined, // no detour limit
            limit: 10_000,
          });
          const want = bruteForce(legs, from, to);
          const g = new Set(
            got.map((i) => key(i.departure, i.arrival, i.legs.length, i.selfTransfer)),
          );
          const w = new Set(
            want.map((j) =>
              key(
                (j.path[0] as DatedLeg).dep,
                (j.path[j.path.length - 1] as DatedLeg).arr,
                j.path.length,
                j.self,
              ),
            ),
          );
          expect([...g].sort(), `seed ${seed} ${from}→${to}`).toEqual([...w].sort());
          compared += 1;
          if (want.some((j) => j.path.length > 1)) withConnections += 1;
        }
      }
    }
    expect(compared).toBe(300 * 30);
    // The networks are dense enough that most pairs need the connection logic.
    expect(withConnections).toBeGreaterThan(3000);
    // About 1 s alone; the full suite runs many files in parallel on the same cores.
  }, 60_000);
});
