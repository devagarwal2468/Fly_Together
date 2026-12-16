import { describe, expect, it } from 'vitest';
import { addDaysIso } from '@/lib/format';
import {
  ANYWHERE,
  isArea,
  localPlace,
  parseArea,
  parseCodes,
  placeFromDto,
  POPULAR_PLACES,
} from '@/lib/places';

describe('places', () => {
  it('parses URL values: upper-case code lists, deduplicated; city names via the Indian list', () => {
    expect(parseCodes('GOI,GOX,GOI')).toBe('GOI,GOX');
    expect(parseCodes('LHR')).toBe('LHR');
    expect(parseCodes('bombay')).toBe('BOM');
    expect(parseCodes('Atlantis')).toBeNull();
    expect(parseCodes('A,B')).toBeNull();
    expect(parseCodes(undefined)).toBeNull();
  });

  it('labels a metro by its name and an airport by its city', () => {
    const a = {
      code: 'LHR',
      name: 'London Heathrow Airport',
      city: 'London',
      country: 'GB',
      countryName: 'United Kingdom',
    };
    expect(placeFromDto({ kind: 'airport', airport: a })).toEqual({
      codes: 'LHR',
      label: 'London',
      detail: 'London Heathrow Airport, United Kingdom',
      badge: 'LHR',
      kind: 'airport',
    });
    expect(
      placeFromDto({
        kind: 'metro',
        key: 'LON',
        name: 'London',
        country: 'GB',
        airports: [a, { ...a, code: 'LGW' }],
      }),
    ).toMatchObject({ codes: 'LHR,LGW', label: 'London', badge: 'ALL' });
  });

  it('turns a state or a country into an explore destination', () => {
    const a = {
      code: 'PAT',
      name: 'Patna Airport',
      city: 'Patna',
      country: 'IN',
      countryName: 'India',
    };
    const bihar = placeFromDto({
      kind: 'region',
      code: 'IN-BR',
      name: 'Bihar',
      country: 'IN',
      countryName: 'India',
      airportCount: 4,
      airports: [a],
    });
    expect(bihar).toEqual({
      codes: 'IN-BR',
      label: 'Bihar',
      detail: 'State · 4 airports',
      badge: 'STATE',
      kind: 'area',
    });
    expect(isArea(bihar)).toBe(true);
    const ca = placeFromDto({
      kind: 'region',
      code: 'US-CA',
      name: 'California',
      country: 'US',
      countryName: 'United States',
      airportCount: 1,
      airports: [a],
    });
    expect(ca.detail).toBe('State, United States · 1 airport');
    expect(
      placeFromDto({
        kind: 'country',
        code: 'TH',
        name: 'Thailand',
        airportCount: 33,
        airports: [a],
      }),
    ).toMatchObject({ codes: 'TH', badge: 'COUNTRY', kind: 'area' });
    expect(isArea(ANYWHERE)).toBe(true);
    expect(isArea(localPlace('PAT'))).toBe(false);
  });

  it('parses explore areas from a URL', () => {
    expect(parseArea('anywhere')).toBe('anywhere');
    expect(parseArea('Anywhere')).toBe('anywhere');
    expect(parseArea('in-br')).toBe('IN-BR');
    expect(parseArea('TH')).toBe('TH');
    expect(parseArea('Bihar!')).toBeNull();
    expect(parseArea(undefined)).toBeNull();
  });

  it('falls back to Indian names, or the codes, without the API', () => {
    expect(localPlace('GOI,GOX').label).toBe('Goa');
    expect(localPlace('PAT').label).toBe('Patna');
    expect(localPlace('LHR').label).toBe('LHR');
    expect(POPULAR_PLACES.map((p) => p.codes)).toContain('GOI,GOX');
  });

  it('adds days across month and year ends', () => {
    expect(addDaysIso('2026-12-25', 14)).toBe('2027-01-08');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
  });
});
