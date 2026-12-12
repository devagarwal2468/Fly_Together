import { describe, expect, it } from 'vitest';
import {
  formatCompactNumber,
  formatDeadline,
  formatRelativeTime,
  formatShortDateTime,
  formatTravelDate,
  moneyText,
  parseRupeesToPaise,
} from '@/lib/format';

const NOW = new Date('2026-12-12T06:30:00Z'); // 12:00 IST

describe('formatTravelDate', () => {
  it('renders a calendar date as weekday, day and month (en-IN)', () => {
    // 27 Oct 2027 is a Wednesday; year is shown because it is not the current year.
    expect(formatTravelDate('2027-10-27', NOW)).toBe('Wed, 27 Oct 2027');
  });

  it('omits the year for dates in the current year', () => {
    expect(formatTravelDate('2026-12-24', NOW)).toBe('Thu, 24 Dec');
  });

  it('computes the weekday instead of trusting copy (27 Oct 2026 is a Tuesday)', () => {
    expect(formatTravelDate('2026-10-27', new Date('2026-01-01T00:00:00Z'))).toBe('Tue, 27 Oct');
  });

  it('returns the input unchanged for malformed dates', () => {
    expect(formatTravelDate('not-a-date', NOW)).toBe('not-a-date');
  });
});

describe('formatDeadline', () => {
  it('formats an instant in IST, 24 h, with the IST label', () => {
    expect(formatDeadline('2026-12-16T18:29:00Z', NOW)).toBe('Wed, 16 Dec, 23:59 IST');
  });

  it('adds the year when the deadline is in another year', () => {
    expect(formatDeadline('2027-01-02T04:30:00Z', NOW)).toBe('Sat, 2 Jan 2027, 10:00 IST');
  });
});

describe('formatShortDateTime', () => {
  it('formats as day month, HH:mm in IST', () => {
    expect(formatShortDateTime('2026-10-27T08:35:00Z')).toBe('27 Oct, 14:05');
  });
});

describe('formatRelativeTime', () => {
  it('says "yesterday" for a day ago', () => {
    expect(formatRelativeTime('2026-12-11T06:00:00Z', NOW)).toBe('yesterday');
  });
  it('uses minutes for recent events', () => {
    expect(formatRelativeTime('2026-12-12T06:25:00Z', NOW)).toBe('5 minutes ago');
  });
  it('says "now" for the last few seconds', () => {
    expect(formatRelativeTime('2026-12-12T06:29:58Z', NOW)).toBe('now');
  });
});

describe('formatCompactNumber', () => {
  it('uses lakh notation with one decimal', () => {
    expect(formatCompactNumber(1_250_000)).toBe('12.5L');
    expect(formatCompactNumber(84_000)).toBe('84K');
    expect(formatCompactNumber(950)).toBe('950');
  });
});

describe('moneyText', () => {
  it('formats paise with lakh grouping', () => {
    expect(moneyText(123_456_700)).toBe('₹12,34,567');
  });
  it('rounds estimates to whole rupees', () => {
    expect(moneyText(459_950, { round: true })).toBe('₹4,600');
  });
  it('keeps exact paise for quotes when non-zero', () => {
    expect(moneyText(459_950)).toBe('₹4,599.5');
  });
  it('formats negative values with a leading minus', () => {
    expect(moneyText(-19_900)).toBe('-₹199');
  });
});

describe('parseRupeesToPaise', () => {
  it('parses plain and grouped rupee strings', () => {
    expect(parseRupeesToPaise('18000')).toBe(1_800_000);
    expect(parseRupeesToPaise('₹12,000')).toBe(1_200_000);
    expect(parseRupeesToPaise(' 4,599.50 ')).toBe(459_950);
  });
  it('rejects empty, negative and non-numeric input', () => {
    expect(parseRupeesToPaise('')).toBeNull();
    expect(parseRupeesToPaise('-5')).toBeNull();
    expect(parseRupeesToPaise('abc')).toBeNull();
    expect(parseRupeesToPaise('1.234')).toBeNull();
  });
});
