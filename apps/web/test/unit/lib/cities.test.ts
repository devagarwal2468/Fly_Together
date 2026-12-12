import { describe, expect, it } from 'vitest';
import { filterCities } from '@/lib/cities';

describe('filterCities', () => {
  it('matches by IATA code first', () => {
    const r = filterCities('pat');
    expect(r[0]?.city.code).toBe('PAT');
  });

  it('matches common aliases (Bangalore -> BLR, Bombay -> BOM, Calcutta -> CCU)', () => {
    expect(filterCities('bangalore')[0]?.city.code).toBe('BLR');
    expect(filterCities('Bombay')[0]?.city.code).toBe('BOM');
    expect(filterCities('calcutta')[0]?.city.code).toBe('CCU');
  });

  it('matches by city-name prefix and reports the matched label', () => {
    const r = filterCities('Ben');
    const codes = r.map((m) => m.city.code);
    expect(codes).toContain('BLR');
    expect(codes).toContain('VNS'); // "benares" alias
    const blr = r.find((m) => m.city.code === 'BLR');
    expect(blr?.matchedAlias).toBeNull();
  });

  it('exposes the alias that matched when the name did not', () => {
    const vns = filterCities('banaras').find((m) => m.city.code === 'VNS');
    expect(vns?.matchedAlias).toBe('banaras');
  });

  it('returns the full list for an empty query, popular hubs first', () => {
    const r = filterCities('');
    expect(r.length).toBeGreaterThan(30);
    expect(r[0]?.city.code).toBe('DEL');
  });

  it('returns an empty list when nothing matches', () => {
    expect(filterCities('zzzz')).toEqual([]);
  });

  it('respects the limit', () => {
    expect(filterCities('a', 5)).toHaveLength(5);
  });
});
