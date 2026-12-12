import { describe, expect, it } from 'vitest';
import { matchesSearch, rankMatches, dayDiff, type MatchableGroup } from '../src/matching';

const g = (over: Partial<MatchableGroup> = {}): MatchableGroup => ({
  id: 'g1',
  originCode: 'BLR',
  destinationCode: 'DEL',
  travelDate: '2026-10-27',
  returnDate: null,
  seatsTaken: 10,
  targetSize: 40,
  ...over,
});

describe('dayDiff', () => {
  it('counts calendar days between ISO dates', () => {
    expect(dayDiff('2026-10-27', '2026-10-29')).toBe(2);
    expect(dayDiff('2026-10-29', '2026-10-27')).toBe(2);
  });
});

describe('matchesSearch', () => {
  const search = { originCode: 'BLR', destinationCode: 'DEL', travelDate: '2026-10-27' };

  it('defaults to exact travel date', () => {
    expect(matchesSearch(g(), search)).toBe(true);
    expect(matchesSearch(g({ travelDate: '2026-10-28' }), search)).toBe(false);
  });

  it('respects a configurable date tolerance', () => {
    expect(matchesSearch(g({ travelDate: '2026-10-28' }), { ...search, toleranceDays: 1 })).toBe(
      true,
    );
    expect(matchesSearch(g({ travelDate: '2026-10-29' }), { ...search, toleranceDays: 1 })).toBe(
      false,
    );
  });

  it('requires the same direction of travel', () => {
    expect(matchesSearch(g({ originCode: 'DEL', destinationCode: 'BLR' }), search)).toBe(false);
  });

  it('keeps one-way and return trips apart', () => {
    expect(matchesSearch(g({ returnDate: '2026-11-03' }), search)).toBe(false);
    expect(
      matchesSearch(g({ returnDate: '2026-11-03' }), { ...search, returnDate: '2026-11-03' }),
    ).toBe(true);
    expect(matchesSearch(g(), { ...search, returnDate: '2026-11-03' })).toBe(false);
  });

  it('search mode also shows the other trip type, but a return date asked for must still match', () => {
    const flex = { ...search, includeOtherTripTypes: true };
    expect(matchesSearch(g({ returnDate: '2026-11-03' }), flex)).toBe(true);
    expect(matchesSearch(g(), { ...flex, returnDate: '2026-11-03' })).toBe(true);
    expect(
      matchesSearch(g({ returnDate: '2026-11-09' }), { ...flex, returnDate: '2026-11-03' }),
    ).toBe(false);
    expect(matchesSearch(g({ travelDate: '2026-10-28', returnDate: '2026-11-03' }), flex)).toBe(
      false,
    );
  });

  it('applies tolerance to return date too', () => {
    const r = { ...search, returnDate: '2026-11-03', toleranceDays: 1 };
    expect(matchesSearch(g({ returnDate: '2026-11-04' }), r)).toBe(true);
    expect(matchesSearch(g({ returnDate: '2026-11-05' }), r)).toBe(false);
  });
});

describe('rankMatches', () => {
  it('puts the closest date first, then the fullest group', () => {
    const search = {
      originCode: 'BLR',
      destinationCode: 'DEL',
      travelDate: '2026-10-27',
      toleranceDays: 2,
    };
    const ranked = rankMatches(
      [
        g({ id: 'far', travelDate: '2026-10-29', seatsTaken: 39 }),
        g({ id: 'exact-small', seatsTaken: 5 }),
        g({ id: 'exact-big', seatsTaken: 30 }),
        g({ id: 'nomatch', destinationCode: 'BOM' }),
      ],
      search,
    );
    expect(ranked.map((x) => x.id)).toEqual(['exact-big', 'exact-small', 'far']);
  });

  it('on the same date, puts the trip type asked for before the fuller other type', () => {
    const search = {
      originCode: 'BLR',
      destinationCode: 'DEL',
      travelDate: '2026-10-27',
      includeOtherTripTypes: true,
    };
    const ranked = rankMatches(
      [
        g({ id: 'return-full', returnDate: '2026-11-03', seatsTaken: 39 }),
        g({ id: 'one-way-small', seatsTaken: 3 }),
      ],
      search,
    );
    expect(ranked.map((x) => x.id)).toEqual(['one-way-small', 'return-full']);
  });
});
