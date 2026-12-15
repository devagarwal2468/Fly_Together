import { describe, expect, it } from 'vitest';
import { addDaysIso } from '@/lib/format';
import { localPlace, parseCodes, placeFromDto, POPULAR_PLACES } from '@/lib/places';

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
