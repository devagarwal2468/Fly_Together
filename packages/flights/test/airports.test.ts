import { describe, expect, it } from 'vitest';
import { buildCatalogue, cleanRegionName } from '../src/airports/build.js';
import { parseCsv, parseCsvRecords } from '../src/airports/csv.js';
import { METROS } from '../src/airports/india.js';
import { AirportIndex, normalise } from '../src/airports/search.js';
import type { Airport } from '../src/airports/types.js';
import { clockOf, isoWeekday, maskOf, minutesOf, runsOn } from '../src/schedule/time.js';

describe('parseCsv', () => {
  it('handles quotes, doubled quotes, commas and line breaks inside fields', () => {
    expect(parseCsv('a,"b,c","say ""hi""","x\ny"\r\n1,2,3,4\n')).toEqual([
      ['a', 'b,c', 'say "hi"', 'x\ny'],
      ['1', '2', '3', '4'],
    ]);
  });
  it('maps records by header and skips blank lines', () => {
    expect(parseCsvRecords('﻿code,name\nIN,India\n\n')).toEqual([{ code: 'IN', name: 'India' }]);
  });
  it('rejects an unterminated quote', () => {
    expect(() => parseCsv('"abc')).toThrow(/quoted/);
  });
});

describe('time helpers', () => {
  it('converts clock times and weekdays', () => {
    expect(minutesOf('23:05')).toBe(1385);
    expect(clockOf(1385 + 65)).toBe('00:10');
    expect(maskOf([1, 7])).toBe(0b1000001);
    expect(isoWeekday('2027-01-17')).toBe(7); // Sunday
    expect(isoWeekday('2027-01-18')).toBe(1);
    expect(() => maskOf([0])).toThrow();
    expect(() => minutesOf('7:15')).toThrow();
  });
  it('knows whether a leg runs on a date', () => {
    const leg = { days: maskOf([3]), validFrom: '2027-01-01', validTo: '2027-01-31' };
    expect(runsOn(leg, '2027-01-20')).toBe(true); // Wednesday
    expect(runsOn(leg, '2027-01-21')).toBe(false);
    expect(runsOn(leg, '2027-02-03')).toBe(false); // after the range
  });
});

const csvAirport = (p: Record<string, string>) => ({
  ident: '',
  type: 'medium_airport',
  name: 'X Airport',
  latitude_deg: '10',
  longitude_deg: '70',
  iso_country: 'IN',
  municipality: 'X',
  scheduled_service: 'yes',
  iata_code: '',
  ...p,
});

describe('buildCatalogue', () => {
  const countries = [
    { code: 'IN', name: 'India' },
    { code: 'IT', name: 'Italy' },
  ];

  it('keeps scheduled airports with an IATA code, fixes Indian city names and adds aliases', () => {
    const { airports } = buildCatalogue(
      [
        csvAirport({
          iata_code: 'GOI',
          name: 'Goa Dabolim International Airport',
          municipality: 'Vasco da Gama',
        }),
        csvAirport({
          iata_code: 'GOA',
          name: 'Genoa Airport',
          municipality: 'Genova',
          iso_country: 'IT',
          type: 'large_airport',
        }),
        csvAirport({ iata_code: '', name: 'No code' }),
        csvAirport({ iata_code: 'ZZZ', scheduled_service: 'no' }),
      ],
      countries,
    );
    expect(airports.map((a) => a.code)).toEqual(['GOA', 'GOI']);
    const goi = airports.find((a) => a.code === 'GOI') as Airport;
    expect(goi).toMatchObject({ city: 'Goa', countryName: 'India', metro: 'GOA', size: 'medium' });
    expect(goi.aliases).toContain('dabolim');
    expect(goi.aliases).toContain('vasco da gama');
  });

  it('keeps an unscheduled airport the schedule flies to, adds missing IATA codes, and counts departures', () => {
    const leg = {
      airline: '6E',
      number: '1',
      origin: 'NNS',
      destination: 'GOI',
      departure: '10:00',
      durationMin: 60,
      days: 0b0000101,
      validFrom: '2027-01-01',
      validTo: '2027-01-31',
      aircraft: 'ATR',
    };
    const { airports, missingScheduleCodes } = buildCatalogue(
      [
        csvAirport({
          ident: 'VIDF',
          iata_code: '',
          scheduled_service: 'no',
          municipality: 'Pithoragarh',
        }),
        csvAirport({ iata_code: 'GOI' }),
      ],
      countries,
      [leg],
      '2027-01-04',
    );
    expect(missingScheduleCodes).toEqual([]);
    expect(airports.find((a) => a.code === 'NNS')?.weeklyDepartures).toBe(2);
    expect(buildCatalogue([], countries, [leg]).missingScheduleCodes).toEqual(['GOI', 'NNS']);
  });
});

const ap = (p: Partial<Airport> & Pick<Airport, 'code' | 'city'>): Airport => ({
  name: `${p.city} Airport`,
  country: 'IN',
  countryName: 'India',
  lat: 0,
  lon: 0,
  size: 'medium',
  aliases: [],
  weeklyDepartures: 0,
  ...p,
});

describe('AirportIndex', () => {
  const index = new AirportIndex([
    ap({ code: 'GOI', city: 'Goa', aliases: ['dabolim'], metro: 'GOA', weeklyDepartures: 400 }),
    ap({ code: 'GOX', city: 'Goa', aliases: ['mopa'], metro: 'GOA', weeklyDepartures: 300 }),
    ap({ code: 'GOA', city: 'Genova', country: 'IT', countryName: 'Italy', size: 'large' }),
    ap({ code: 'HYD', city: 'Hyderabad', size: 'large', weeklyDepartures: 1500 }),
    ap({ code: 'HDD', city: 'Hyderabad', country: 'PK', countryName: 'Pakistan' }),
    ap({ code: 'BOM', city: 'Mumbai', aliases: ['bombay'], size: 'large', metro: 'BOM' }),
    ap({ code: 'KRK', city: 'Kraków', country: 'PL', countryName: 'Poland' }),
  ]);
  const labels = (q: string) =>
    index
      .search(q)
      .map((m) =>
        m.kind === 'metro'
          ? `metro:${m.key}`
          : m.kind === 'airport'
            ? m.airport.code
            : `${m.kind}:${m.code}`,
      );

  it('puts a city with several airports first, then its airports', () => {
    expect(labels('goa').slice(0, 3)).toEqual(['metro:GOA', 'GOI', 'GOX']);
  });
  it('matches codes, aliases, prefixes, accents and case', () => {
    expect(labels('HYD')[0]).toBe('HYD');
    expect(labels('hyder')).toEqual(['HYD', 'HDD']);
    expect(labels('bomb')).toEqual(['BOM']); // a metro needs two airports in the results
    expect(labels('mopa')).toEqual(['GOX']);
    expect(labels('krakow')).toEqual(['KRK']);
    expect(labels('  ')).toEqual([]);
    expect(labels('zzzz')).toEqual([]);
  });
  it('looks airports up by code', () => {
    expect(index.get('hyd')?.city).toBe('Hyderabad');
    expect(index.get('XXX')).toBeUndefined();
  });
  it('normalises text', () => {
    expect(normalise('  São Paulo–Guarulhos ')).toBe('sao paulo guarulhos');
  });
});

describe('AirportIndex: states and countries', () => {
  const index = new AirportIndex([
    ap({ code: 'PAT', city: 'Patna', region: 'IN-BR', regionName: 'Bihar', weeklyDepartures: 200 }),
    ap({ code: 'GAY', city: 'Gaya', region: 'IN-BR', regionName: 'Bihar', weeklyDepartures: 30 }),
    ap({ code: 'DEL', city: 'Delhi', region: 'IN-DL', regionName: 'Delhi', size: 'large' }),
    ap({ code: 'IXL', city: 'Leh', region: 'IN-LA', regionName: 'Ladakh', weeklyDepartures: 40 }),
    ap({ code: 'BKK', city: 'Bangkok', country: 'TH', countryName: 'Thailand', size: 'large' }),
    ap({ code: 'HKT', city: 'Phuket', country: 'TH', countryName: 'Thailand' }),
    ap({
      code: 'JFK',
      city: 'New York',
      country: 'US',
      countryName: 'United States',
      region: 'US-NY',
      regionName: 'New York',
      size: 'large',
      metro: 'NYC',
    }),
    ap({
      code: 'LGA',
      city: 'New York',
      country: 'US',
      countryName: 'United States',
      region: 'US-NY',
      regionName: 'New York',
      size: 'large',
      metro: 'NYC',
    }),
    ap({
      code: 'BUF',
      city: 'Buffalo',
      country: 'US',
      countryName: 'United States',
      region: 'US-NY',
      regionName: 'New York',
    }),
    ap({
      code: 'USA',
      city: 'Concord',
      country: 'US',
      countryName: 'United States',
      region: 'US-NC',
      regionName: 'North Carolina',
    }),
  ]);
  const top = (q: string) => {
    const m = index.search(q)[0];
    if (!m) return undefined;
    return m.kind === 'airport'
      ? m.airport.code
      : m.kind === 'metro'
        ? `metro:${m.key}`
        : `${m.kind}:${m.code}`;
  };

  it('offers a whole state first, then its airports', () => {
    const r = index.search('bihar');
    expect(r[0]).toMatchObject({
      kind: 'region',
      code: 'IN-BR',
      name: 'Bihar',
      codes: ['PAT', 'GAY'],
    });
    expect(r.slice(1).map((m) => (m.kind === 'airport' ? m.airport.code : m.kind))).toEqual([
      'PAT',
      'GAY',
    ]);
    expect(top('bih')).toBe('region:IN-BR');
  });
  it('offers a whole country, also by its everyday name', () => {
    expect(top('thailand')).toBe('country:TH');
    expect(top('usa')).toBe('country:US'); // not the Concord airport whose code is USA
  });
  it('keeps a city above a state or country with the same name', () => {
    expect(top('new york')).toBe('metro:NYC');
    expect(index.search('new york').some((m) => m.kind === 'region')).toBe(true);
  });
  it('leaves out a state that is only its own city, and turns a one-airport state into the airport', () => {
    expect(index.search('delhi').some((m) => m.kind === 'region')).toBe(false);
    expect(top('ladakh')).toBe('IXL');
    expect(index.search('ladakh').filter((m) => m.kind === 'airport')).toHaveLength(1);
  });
  it('lists the airports of an area, busiest first', () => {
    expect(index.airportsIn('in-br').map((a) => a.code)).toEqual(['PAT', 'GAY']);
    expect(index.area('TH')).toMatchObject({ kind: 'country', name: 'Thailand' });
    expect(index.area('XX')).toBeUndefined();
    // Not suggested (it is just the city), but still a valid explore area.
    expect(index.area('IN-DL')).toMatchObject({ kind: 'region', name: 'Delhi' });
    expect(index.airportsIn('IN-DL').map((a) => a.code)).toEqual(['DEL']);
  });
});

describe('cleanRegionName', () => {
  it('uses everyday names and drops placeholders', () => {
    expect(cleanRegionName('Delhi (National Capital Territory)')).toBe('Delhi');
    expect(cleanRegionName('Pondicherry')).toBe('Puducherry');
    expect(cleanRegionName('(unassigned)')).toBe('');
  });
});

describe('METROS', () => {
  it('lists every airport in one metro at most', () => {
    const codes = Object.values(METROS).flatMap((m) => m.codes);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
