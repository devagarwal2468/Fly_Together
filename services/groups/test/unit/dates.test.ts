import { describe, expect, it } from 'vitest';
import { BusinessRuleError } from '@ft/platform';
import {
  addDays,
  assertTravelDatesAllowed,
  computeBookingDeadline,
  istEndOfDay,
  istToday,
} from '../../src/services/dates';

const reason = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    if (e instanceof BusinessRuleError) return e.reason;
    throw e;
  }
  return undefined;
};

describe('IST calendar helpers', () => {
  it('uses the Indian calendar day, not UTC', () => {
    // 20:00 UTC is already 01:30 the next day in India.
    expect(istToday(new Date('2027-01-31T20:00:00Z'))).toBe('2027-02-01');
    expect(istToday(new Date('2027-01-31T18:29:59Z'))).toBe('2027-01-31');
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('places 23:59 IST at 18:29 UTC', () => {
    expect(istEndOfDay('2027-03-10').toISOString()).toBe('2027-03-10T18:29:00.000Z');
  });
});

describe('computeBookingDeadline', () => {
  const now = new Date('2027-01-01T06:30:00Z'); // 12:00 IST

  it('is travel date minus N days at 23:59 IST', () => {
    const d = computeBookingDeadline({ travelDate: '2027-03-10', daysBefore: 21, now });
    expect(d.toISOString()).toBe('2027-02-17T18:29:00.000Z');
  });

  it('is never earlier than now + 24h', () => {
    const d = computeBookingDeadline({ travelDate: '2027-01-10', daysBefore: 21, now });
    expect(d.toISOString()).toBe('2027-01-02T06:30:00.000Z');
  });

  it('refuses travel too close to leave 24h before the eve of departure', () => {
    // The eve of departure (01-02 23:59 IST) is ~36h away: allowed, deadline = now + 24h.
    expect(() =>
      computeBookingDeadline({ travelDate: '2027-01-03', daysBefore: 21, now }),
    ).not.toThrow();
    // Departure tomorrow: the eve is today 23:59 IST, under 24h away.
    expect(
      reason(() => computeBookingDeadline({ travelDate: '2027-01-02', daysBefore: 21, now })),
    ).toBe('TRAVEL_TOO_SOON');
    expect(
      reason(() => computeBookingDeadline({ travelDate: '2027-01-01', daysBefore: 21, now })),
    ).toBe('TRAVEL_TOO_SOON');
  });

  it('never lets the deadline fall on or after the travel day', () => {
    const d = computeBookingDeadline({ travelDate: '2027-01-03', daysBefore: 21, now });
    expect(d.getTime()).toBeLessThanOrEqual(istEndOfDay('2027-01-02').getTime());
    expect(d.getTime()).toBeGreaterThanOrEqual(now.getTime() + 24 * 3600_000);
  });
});

describe('assertTravelDatesAllowed', () => {
  const now = new Date('2027-01-01T06:30:00Z');
  const check = (travelDate: string, returnDate: string | null = null) =>
    reason(() => assertTravelDatesAllowed({ travelDate, returnDate, now, horizonDays: 330 }));

  it('accepts dates inside the booking horizon', () => {
    expect(check('2027-03-10', '2027-03-15')).toBeUndefined();
    expect(check(addDays('2027-01-01', 330))).toBeUndefined();
  });

  it('rejects travel dates in the past', () => {
    expect(check('2026-12-31')).toBe('TRAVEL_DATE_IN_PAST');
  });

  it('rejects dates beyond the horizon, including the return date', () => {
    expect(check(addDays('2027-01-01', 331))).toBe('TRAVEL_DATE_BEYOND_HORIZON');
    expect(check('2027-03-10', addDays('2027-01-01', 331))).toBe('TRAVEL_DATE_BEYOND_HORIZON');
  });
});
