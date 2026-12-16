// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { CalendarDayDto } from '@ft/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  daysInMonth,
  isMonth,
  MonthCalendar,
  monthGrid,
  shiftMonth,
} from '@/components/flights/month-calendar';

afterEach(cleanup);

describe('month helpers', () => {
  it('accepts only real months', () => {
    expect(isMonth('2027-01')).toBe(true);
    expect(isMonth('2027-13')).toBe(false);
    expect(isMonth('2027-1')).toBe(false);
    expect(isMonth(undefined)).toBe(false);
  });

  it('moves across year ends and counts leap days', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2027-02')).toBe(28);
  });

  it('lays a month out in Monday-first weeks of seven', () => {
    // 1 Jan 2027 is a Friday: four empty cells (Mon–Thu) before it.
    const weeks = monthGrid('2027-01');
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]!.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    // February 2027 starts on a Monday and fills exactly four weeks.
    expect(monthGrid('2027-02')).toHaveLength(4);
  });
});

describe('<MonthCalendar>', () => {
  const day = (date: string, direct: number | null, lowest: number | null): CalendarDayDto => ({
    date,
    direct,
    fastestDirectMin: direct ? 60 : null,
    lowest,
    level: null,
  });
  const days = [
    day('2027-01-20', 11, 4054),
    day('2027-01-21', 11, 5200),
    day('2027-01-22', 0, null),
  ];
  const props = {
    month: '2027-01',
    days,
    current: '2027-01-20',
    floor: '2027-01-18',
    last: '2027-12',
    hrefFor: (d: string) => `/d/${d}`,
    monthHref: (m: string) => `/m/${m}`,
  };

  it('links each day from the floor on, marks the chosen one and the cheapest price', () => {
    render(<MonthCalendar {...props} />);
    const chosen = screen.getByRole('link', { current: 'date' });
    expect(chosen).toHaveAttribute('href', '/d/2027-01-20');
    expect(chosen).toHaveAccessibleName('20 January 2027, 11 direct, ₹4,054');
    // Days before the floor are not links.
    expect(screen.queryByRole('link', { name: /^17 January/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^18 January/ })).toBeInTheDocument();
  });

  it('shows the lowest of the month in green, never a guessed price', () => {
    render(<MonthCalendar {...props} current="2027-01-25" />);
    expect(screen.getByText('₹4,054')).toHaveClass('text-success-700');
    expect(screen.getByText('₹5,200')).not.toHaveClass('text-success-700');
    expect(screen.getAllByText(/₹/)).toHaveLength(2);
  });

  it('stops paging before the floor month and after the last month', () => {
    render(<MonthCalendar {...props} />);
    expect(screen.queryByRole('link', { name: 'Previous month' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Next month' })).toHaveAttribute('href', '/m/2027-02');
    cleanup();
    render(<MonthCalendar {...props} month="2027-12" days={[]} />);
    expect(screen.getByRole('link', { name: 'Previous month' })).toHaveAttribute(
      'href',
      '/m/2027-11',
    );
    expect(screen.queryByRole('link', { name: 'Next month' })).toBeNull();
  });
});
