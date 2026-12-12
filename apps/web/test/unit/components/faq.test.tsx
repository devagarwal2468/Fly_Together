// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { Faq } from '@/components/landing/faq';

afterEach(cleanup);

describe('<Faq>', () => {
  it('uses native disclosure widgets, all closed at first', () => {
    const { container } = render(<Faq />);
    const items = container.querySelectorAll('details');
    expect(items).toHaveLength(8);
    for (const d of items) {
      expect(d.firstElementChild?.tagName).toBe('SUMMARY');
      expect(d).not.toHaveAttribute('open');
    }
    expect(screen.getByRole('region', { name: 'Straight answers.' })).toBe(
      container.querySelector('#faq'),
    );
  });

  it('opens and closes an answer from its summary', async () => {
    const user = userEvent.setup();
    const { container } = render(<Faq />);
    const summary = screen.getByText('Is a discount guaranteed?');
    const details = summary.closest('details')!;
    await user.click(summary);
    expect(details).toHaveAttribute('open');
    expect(details).toHaveTextContent('Group fares are not always lower than individual fares');
    await user.click(summary);
    expect(details).not.toHaveAttribute('open');
    expect(container.querySelectorAll('details[open]')).toHaveLength(0);
  });
});
