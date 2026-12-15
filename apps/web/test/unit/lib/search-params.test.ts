import { describe, expect, it } from 'vitest';
import { parseSearchParams, searchHref } from '@/lib/search-params';

describe('parseSearchParams', () => {
  it('resolves city names and aliases to IATA codes', () => {
    const p = parseSearchParams({
      from: 'bangalore',
      to: 'DEL',
      date: '2026-10-27',
      seats: '2',
      tolerance: '1',
    });
    expect(p).toMatchObject({
      from: 'BLR',
      to: 'DEL',
      date: '2026-10-27',
      seats: 2,
      tolerance: 1,
      errors: [],
      empty: false,
    });
  });
  it('clamps seats and tolerance', () => {
    const p = parseSearchParams({
      from: 'BLR',
      to: 'DEL',
      date: '2026-10-27',
      seats: '40',
      tolerance: '9',
    });
    expect(p.seats).toBe(9);
    expect(p.tolerance).toBe(3);
  });
  it('reports unknown cities, same-city routes and bad dates', () => {
    expect(
      parseSearchParams({ from: 'Atlantis', to: 'DEL', date: '2026-10-27' }).errors[0],
    ).toMatch(/Atlantis/);
    expect(parseSearchParams({ from: 'DEL', to: 'delhi', date: '2026-10-27' }).errors).toContain(
      'From and To must be different places.',
    );
    expect(parseSearchParams({ from: 'DEL', to: 'PAT', date: '2026-02-30' }).errors).toContain(
      'The travel date is not valid.',
    );
  });
  it('keeps airport code lists for cities with several airports, and old city-name links', () => {
    const p = parseSearchParams({ from: 'GOI,GOX,GOI', to: 'LHR', date: '2027-01-20' });
    expect([p.from, p.to, p.errors]).toEqual(['GOI,GOX', 'LHR', []]);
    expect(parseSearchParams({ from: 'patna', to: 'DEL', date: '2027-01-20' }).from).toBe('PAT');
    expect(parseSearchParams({ from: 'GOI,gox', to: 'DEL', date: '2027-01-20' }).errors[0]).toMatch(
      /GOI,gox/,
    );
  });
  it('treats an empty query as the blank search form', () => {
    expect(parseSearchParams({}).empty).toBe(true);
  });
  it('builds a canonical href', () => {
    expect(searchHref({ from: 'BLR', to: 'DEL', date: '2026-10-27', seats: 2, tolerance: 1 })).toBe(
      '/search?from=BLR&to=DEL&date=2026-10-27&seats=2&tolerance=1',
    );
  });
});
