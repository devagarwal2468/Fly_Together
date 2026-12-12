// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  istLocalToIso,
  isoToIstLocal,
  maskPhone,
  percentToBps,
} from '@/components/admin/admin-format';
import {
  funnelBars,
  percent,
  STAGE_RAMP,
  statusBars,
  topRoutes,
  weekPoints,
} from '@/components/admin/chart-data';

describe('maskPhone / formatPhone', () => {
  it('masks all but the first two and last three digits', () => {
    expect(maskPhone('+919876543210')).toBe('+91 98•••••210');
  });
  it('handles missing and short values', () => {
    expect(maskPhone(null)).toBe('—');
    expect(maskPhone('123')).toBe('••••');
  });
  it('formats a revealed number in two blocks', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210');
  });
});

describe('IST datetime-local conversion', () => {
  it('treats the wall-clock value as IST', () => {
    expect(istLocalToIso('2026-10-15T14:00')).toBe('2026-10-15T14:00:00+05:30');
    expect(new Date(istLocalToIso('2026-10-15T14:00')!).toISOString()).toBe(
      '2026-10-15T08:30:00.000Z',
    );
  });
  it('rejects malformed or impossible values', () => {
    expect(istLocalToIso('')).toBeNull();
    expect(istLocalToIso('15/10/2026 14:00')).toBeNull();
    expect(istLocalToIso('2026-02-31T10:00')).toBeNull();
  });
  it('round-trips an instant back to an IST input value', () => {
    expect(isoToIstLocal('2026-10-15T08:30:00Z')).toBe('2026-10-15T14:00');
    expect(isoToIstLocal('nope')).toBe('');
  });
});

describe('percentToBps', () => {
  it('converts percentages to basis points', () => {
    expect(percentToBps('25')).toBe(2500);
    expect(percentToBps('12.5')).toBe(1250);
    expect(percentToBps('')).toBeNull();
    expect(percentToBps('101')).toBeNull();
    expect(percentToBps('abc')).toBeNull();
  });
});

describe('chart data shaping', () => {
  it('orders statuses by workflow with an ordinal ramp and zero-fills gaps', () => {
    const bars = statusBars({ GATHERING: 4, BOOKING_CONFIRMED: 1, CANCELLED: 2 });
    expect(bars.map((b) => b.key)).toEqual([
      'GATHERING',
      'MIN_REACHED',
      'REQUESTING_QUOTES',
      'QUOTE_RECEIVED',
      'PASSENGER_CONFIRMATION',
      'BOOKING_CONFIRMED',
      'CANCELLED',
    ]);
    expect(bars[0]).toMatchObject({ value: 4, fill: STAGE_RAMP[0] });
    expect(bars[1]?.value).toBe(0);
    expect(bars[5]?.fill).toBe(STAGE_RAMP[5]);
  });

  it('builds the conversion funnel in stage order', () => {
    expect(
      funnelBars({ created: 10, reachedMinimum: 6, quoted: 3, booked: 1 }).map((b) => b.value),
    ).toEqual([10, 6, 3, 1]);
    expect(percent(1, 10)).toBe('10%');
    expect(percent(1, 0)).toBe('—');
  });

  it('keeps the top routes and folds the rest into Other', () => {
    const routes = Array.from({ length: 10 }, (_, i) => ({
      originCode: 'DEL',
      destinationCode: `C${i}`,
      groups: 1,
      seats: i + 1,
    }));
    const bars = topRoutes(routes, 3);
    expect(bars.map((b) => b.label)).toEqual(['DEL → C9', 'DEL → C8', 'DEL → C7', 'Other (7)']);
    expect(bars[3]?.value).toBe(28);
  });

  it('labels weeks in IST', () => {
    expect(weekPoints([{ weekStart: '2026-12-07', count: 3 }])).toEqual([
      { key: '2026-12-07', label: '7 Dec', value: 3 },
    ]);
  });
});
