// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Countdown } from '@/components/groups/countdown';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('<Countdown>', () => {
  it('shows time left and the absolute IST deadline', () => {
    vi.setSystemTime(new Date('2026-12-10T06:30:00.000Z'));
    render(<Countdown deadline="2026-12-16T18:29:00.000Z" />);
    const text = screen.getByText(/Pool closes/).textContent ?? '';
    expect(text).toMatch(/Pool closes in/);
    expect(text).toContain('16 Dec');
    expect(text).toContain('23:59 IST');
  });

  it('shows only the date when the deadline is more than a week away', () => {
    vi.setSystemTime(new Date('2026-12-10T06:30:00.000Z'));
    render(<Countdown deadline="2027-10-05T18:29:00.000Z" />);
    const text = screen.getByText(/Pool closes/).textContent ?? '';
    expect(text).toBe('Pool closes Tue, 5 Oct 2027, 23:59 IST');
  });

  it('says "today" when the real deadline is within the day', () => {
    vi.setSystemTime(new Date('2026-12-16T10:00:00.000Z'));
    render(<Countdown deadline="2026-12-16T18:29:00.000Z" />);
    expect(screen.getByText(/Pool closes today 23:59 IST/)).toBeInTheDocument();
  });

  it('switches to the closed text once the deadline passes, without resetting', () => {
    vi.setSystemTime(new Date('2026-12-16T18:28:30.000Z'));
    render(<Countdown deadline="2026-12-16T18:29:00.000Z" />);
    expect(screen.queryByText(/Pool closed/)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(screen.getByText(/Pool closed/)).toBeInTheDocument();
  });
});
