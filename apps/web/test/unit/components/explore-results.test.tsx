import type { ExploreDestinationDto } from '@ft/contracts';
import { describe, expect, it } from 'vitest';
import { arrange, parseExploreView, topStates } from '@/components/explore/explore-results';

const dest = (
  key: string,
  p: { region?: string; week?: number; day?: number; fastest?: number | null; price?: number },
): ExploreDestinationDto => ({
  key,
  city: key,
  ...(p.region ? { regionName: p.region } : {}),
  country: 'IN',
  countryName: 'India',
  codes: [key],
  distanceKm: 1000,
  schedule: {
    directPerWeek: p.week ?? 0,
    directThatDay: p.day ?? 0,
    fastestMin: p.fastest ?? null,
    fewestStops: p.day ? 0 : 1,
    airlines: [],
  },
  price: p.price ? { lowest: p.price, retrievedAt: '2026-12-16T05:00:00Z' } : null,
});

const list = [
  dest('PAT', { region: 'Bihar', week: 80, day: 11, fastest: 90 }),
  dest('GAY', { region: 'Bihar', week: 20, day: 0, fastest: 200, price: 4100 }),
  dest('COK', { region: 'Kerala', week: 50, day: 7, fastest: 190, price: 5200 }),
  dest('XXX', { region: 'Kerala', week: 0, day: 0, fastest: null }),
];
const base = { sort: 'popular' as const, directOnly: false, state: null, showAll: false };

describe('explore view', () => {
  it('parses the URL defensively', () => {
    expect(parseExploreView({})).toEqual(base);
    expect(parseExploreView({ sort: 'fastest', direct: '1', state: 'Kerala', all: '1' })).toEqual({
      sort: 'fastest',
      directOnly: true,
      state: 'Kerala',
      showAll: true,
    });
    expect(parseExploreView({ sort: 'evil' }).sort).toBe('popular');
  });

  it('keeps the popular order, sorts by fastest or checked price, and filters', () => {
    expect(arrange(list, base).map((d) => d.key)).toEqual(['PAT', 'GAY', 'COK', 'XXX']);
    expect(arrange(list, { ...base, sort: 'fastest' }).map((d) => d.key)).toEqual([
      'PAT',
      'COK',
      'GAY',
      'XXX',
    ]);
    // Checked prices first, cheapest first; unpriced keep their order after them.
    expect(arrange(list, { ...base, sort: 'price' }).map((d) => d.key)).toEqual([
      'GAY',
      'COK',
      'PAT',
      'XXX',
    ]);
    expect(arrange(list, { ...base, directOnly: true }).map((d) => d.key)).toEqual(['PAT', 'COK']);
    expect(arrange(list, { ...base, state: 'Kerala' }).map((d) => d.key)).toEqual(['COK', 'XXX']);
  });

  it('ranks states by flights a week', () => {
    expect(topStates(list)).toEqual(['Bihar', 'Kerala']);
  });
});
