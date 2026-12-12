// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusTimeline } from '@/components/groups/status-timeline';

afterEach(cleanup);

describe('<StatusTimeline>', () => {
  it('lists all stages with text state and marks the current step', () => {
    render(<StatusTimeline status="REQUESTING_QUOTES" />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(6);
    const current = items.filter((li) => li.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(1);
    expect(within(current[0]!).getByText(/Current step/)).toBeInTheDocument();
    expect(screen.getAllByText(/^Completed:/)).toHaveLength(2);
    expect(screen.getAllByText(/^Not started:/)).toHaveLength(3);
  });

  it('shows where a cancelled group stopped', () => {
    render(<StatusTimeline status="CANCELLED" cancelledAfter="REQUESTING_QUOTES" />);
    expect(screen.getByText(/Stopped here/)).toBeInTheDocument();
    expect(
      screen.queryAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step'),
    ).toHaveLength(0);
  });

  it('compact variant keeps a text label for the current stage', () => {
    render(<StatusTimeline status="GATHERING" compact />);
    expect(screen.getByRole('list', { name: 'Group progress' })).toBeInTheDocument();
    expect(screen.getAllByText(/Current step/)).toHaveLength(1);
  });
});
