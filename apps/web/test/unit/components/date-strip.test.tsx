// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { CalendarDayDto } from '@ft/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DateStrip, stripStart } from '@/components/flights/date-strip';
import { addDaysIso } from '@/lib/format';

afterEach(cleanup);

const week = (start: string, lowest: Record<number, number> = {}): CalendarDayDto[] =>
  Array.from({ length: 7 }, (_, i) => ({
    date: addDaysIso(start, i),
    direct: i === 5 ? 0 : 3 + i,
    fastestDirectMin: 120,
    lowest: lowest[i] ?? null,
    level: null,
  }));

const items = () => screen.getAllByRole('listitem');
const phoneHidden = (li: HTMLElement) => li.className.includes('hidden');

describe('<DateStrip>', () => {
  it('starts three days before the date, never before today', () => {
    expect(stripStart('2027-01-10', '2027-01-01')).toBe('2027-01-07');
    expect(stripStart('2027-01-02', '2027-01-01')).toBe('2027-01-01');
  });

  it('keeps the chosen day in the middle of the five a phone shows', () => {
    const days = week('2027-01-07');
    render(
      <DateStrip days={days} current="2027-01-10" today="2027-01-01" hrefFor={(d) => `/?d=${d}`} />,
    );
    expect(items().map(phoneHidden)).toEqual([true, false, false, false, false, false, true]);
    expect(screen.getByRole('link', { current: 'date' })).toHaveAttribute('href', '/?d=2027-01-10');
  });

  it('shows the first five days when the chosen day is today', () => {
    render(
      <DateStrip
        days={week('2027-01-01')}
        current="2027-01-01"
        today="2027-01-01"
        hrefFor={() => '/'}
      />,
    );
    expect(items().map(phoneHidden)).toEqual([false, false, false, false, false, true, true]);
    // Nothing earlier than today to go back to.
    expect(screen.queryByRole('link', { name: 'Earlier dates' })).toBeNull();
  });

  it('always shows the flight count, and a checked price under it when there is one', () => {
    render(
      <DateStrip
        days={week('2027-01-07', { 1: 5200, 2: 4100 })}
        current="2027-01-10"
        today="2027-01-01"
        hrefFor={() => '/'}
      />,
    );
    const second = items()[1]!;
    expect(second).toHaveTextContent('4 direct');
    expect(second).toHaveTextContent('₹5,200');
    expect(items()[5]).toHaveTextContent('No direct');
    // The lowest price is the green one.
    expect(screen.getByText('₹4,100')).toHaveClass('text-success-700');
    expect(screen.getByText('₹5,200')).not.toHaveClass('text-success-700');
  });
});
