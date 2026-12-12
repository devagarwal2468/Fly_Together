import { describe, expect, it } from 'vitest';
import { weekStarts } from '../../src/services/stats.service';

describe('weekStarts', () => {
  it('returns the last N Mondays in IST, oldest first', () => {
    // Friday 2027-01-01 12:00 IST; Sunday 2027-01-03 23:00 IST is still the same week.
    expect(weekStarts(new Date('2027-01-01T06:30:00Z'), 3)).toEqual([
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(weekStarts(new Date('2027-01-03T17:30:00Z'), 1)).toEqual(['2026-12-28']);
    // Monday 2027-01-04 00:30 IST is a new week even though it is still Sunday in UTC.
    expect(weekStarts(new Date('2027-01-03T19:00:00Z'), 1)).toEqual(['2027-01-04']);
  });
});
