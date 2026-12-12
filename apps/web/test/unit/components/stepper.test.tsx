// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Stepper } from '@/components/ui/stepper';

afterEach(cleanup);

function Harness({ initial = 1, max = 3 }: { initial?: number; max?: number }) {
  const [v, setV] = useState(initial);
  return (
    <Stepper
      label="Seats"
      hint="Up to 3"
      value={v}
      onChange={setV}
      min={1}
      max={max}
      name="seats"
      unit="seat"
    />
  );
}

const group = () => screen.getByRole('group', { name: 'Seats' });

describe('<Stepper>', () => {
  it('is a labelled group with outcome-labelled buttons and a live count', () => {
    render(<Harness />);
    const g = group();
    expect(within(g).getByRole('button', { name: 'Remove one seat' })).toBeInTheDocument();
    expect(within(g).getByRole('button', { name: 'Add one seat' })).toBeInTheDocument();
    const out = within(g).getByRole('status');
    expect(out.tagName).toBe('OUTPUT');
    expect(out).toHaveAttribute('aria-live', 'polite');
    expect(out).toHaveTextContent('1');
  });

  it('disables the buttons at the limits', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const remove = screen.getByRole('button', { name: 'Remove one seat' });
    const add = screen.getByRole('button', { name: 'Add one seat' });
    expect(remove).toBeDisabled();
    await user.click(add);
    await user.click(add);
    expect(screen.getByRole('status')).toHaveTextContent('3');
    expect(add).toBeDisabled();
    expect(remove).toBeEnabled();
  });

  it('works from the keyboard and submits the value through a hidden input', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    screen.getByRole('button', { name: 'Add one seat' }).focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(screen.getByRole('status')).toHaveTextContent('3');
    expect(
      container.querySelector<HTMLInputElement>('input[type="hidden"][name="seats"]')!.value,
    ).toBe('3');
    screen.getByRole('button', { name: 'Remove one seat' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('2');
  });
});
