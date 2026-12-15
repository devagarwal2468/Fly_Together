import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AirportIndex,
  addDays,
  decodeSchedule,
  runsOn,
  searchItineraries,
  type AirportCatalogue,
} from '../src/index.js';

/**
 * Checks on the bundled data files (packages/flights/data), rebuilt by
 * scripts/data/import-flight-data.ts. The Goa → Hyderabad figures were counted independently from
 * the DGCA PDFs' text on 2026-12-15 (both from Goa's departure list and Hyderabad's arrival list).
 */
const read = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const catalogue = read('airports.json') as AirportCatalogue;
const schedule = decodeSchedule(read('schedule.json'));
const index = new AirportIndex(catalogue.airports);

const weekly = (origin: string, destination: string, monday: string) => {
  const flown = new Set<string>();
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(monday, i);
    for (const l of schedule.legs) {
      if (l.origin === origin && l.destination === destination && runsOn(l, day)) {
        flown.add(`${day} ${l.airline}${l.number}`);
      }
    }
  }
  return flown.size;
};

describe('bundled airport catalogue', () => {
  it('covers the world and India', () => {
    expect(catalogue.source.licence).toBe('Public domain');
    expect(catalogue.airports.length).toBeGreaterThan(4000);
    expect(catalogue.airports.filter((a) => a.country === 'IN').length).toBeGreaterThanOrEqual(116);
    for (const code of ['DEL', 'BOM', 'GOI', 'GOX', 'HYD', 'DXB', 'LHR', 'JFK', 'SIN']) {
      expect(index.get(code), code).toBeDefined();
    }
  });
  it('has unique codes and valid coordinates', () => {
    const codes = catalogue.airports.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const a of catalogue.airports) {
      expect(Math.abs(a.lat) <= 90 && Math.abs(a.lon) <= 180, a.code).toBe(true);
    }
  });
});

describe('bundled DGCA schedule', () => {
  it('names its source and season', () => {
    expect(schedule.source).toMatchObject({
      name: 'DGCA approved domestic schedule',
      publishedDate: '2026-10-22',
      coversFrom: '2026-10-25',
      coversTo: '2027-03-27',
    });
    expect(Object.keys(schedule.airlines).sort()).toEqual([
      '6E',
      '9I',
      'AI',
      'I7',
      'IC',
      'IX',
      'QP',
      'S5',
      'SG',
    ]);
  });
  it('flies only between airports in the catalogue', () => {
    for (const l of schedule.legs) {
      expect(index.get(l.origin), l.origin).toBeDefined();
      expect(index.get(l.destination), l.destination).toBeDefined();
    }
  });
  it('matches the independent count for Goa → Hyderabad (week of 14 Dec 2026)', () => {
    expect(weekly('GOI', 'HYD', '2026-12-14')).toBe(36);
    expect(weekly('GOX', 'HYD', '2026-12-14')).toBe(42);
  });
  it('finds connections on the real network quickly', () => {
    const t0 = performance.now();
    const r = searchItineraries(schedule.legs, {
      origins: ['DBR'],
      destinations: ['TRV'],
      date: '2027-01-20',
      locate: (c) => index.get(c),
    });
    const ms = performance.now() - t0;
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((i) => i.stops >= 1)).toBe(true); // no direct Darbhanga–Thiruvananthapuram flight
    expect(ms).toBeLessThan(500); // about 10 ms on the development PC
  });
});
