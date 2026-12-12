// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { SavingsCalculator } from '@/components/landing/savings-calculator';

afterEach(cleanup);

describe('<SavingsCalculator>', () => {
  it('starts with the ₹18,000 → ₹12,000 example, net of the ₹199 fee', () => {
    render(<SavingsCalculator />);
    expect(screen.getByText('You could save about')).toBeInTheDocument();
    expect(screen.getByText('Illustrative, not a quote')).toBeInTheDocument();
    // 18,000 - (12,000 + 199) = 5,801
    expect(screen.getByText('₹5,801')).toBeInTheDocument();
  });

  it('recalculates for more seats', async () => {
    const user = userEvent.setup();
    render(<SavingsCalculator />);
    await user.click(screen.getByRole('button', { name: /increase|add|more/i }));
    expect(screen.getByText('₹11,602')).toBeInTheDocument();
  });

  it('does not claim a saving when the group fare is higher', async () => {
    const user = userEvent.setup();
    render(<SavingsCalculator />);
    const group = screen.getByLabelText('Expected group fare, per person');
    await user.clear(group);
    await user.type(group, '19000');
    expect(screen.getByText(/does not save money/)).toBeInTheDocument();
    expect(screen.queryByText('You could save about')).toBeNull();
  });

  it('flags an invalid amount on the right field', async () => {
    const user = userEvent.setup();
    render(<SavingsCalculator />);
    const solo = screen.getByLabelText('Fare you would pay alone, per person');
    await user.clear(solo);
    await user.type(solo, 'abc');
    expect(solo).toHaveAttribute('aria-invalid', 'true');
  });
});
