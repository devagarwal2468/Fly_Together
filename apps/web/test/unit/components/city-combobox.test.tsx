// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { CityCombobox } from '@/components/search/city-combobox';

afterEach(cleanup);

function Harness({ initial = null }: { initial?: string | null }) {
  const [v, setV] = useState<string | null>(initial);
  return (
    <form aria-label="f">
      <CityCombobox label="From" name="from" value={v} onChange={setV} />
      <output data-testid="value">{v ?? ''}</output>
    </form>
  );
}

const hidden = () => document.querySelector<HTMLInputElement>('input[type="hidden"][name="from"]')!;

describe('<CityCombobox>', () => {
  it('is an APG combobox wired to its listbox', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'From' });
    expect(box).toHaveAttribute('aria-expanded', 'false');
    await user.type(box, 'mum');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox');
    expect(box).toHaveAttribute('aria-controls', list.id);
    expect(screen.getAllByRole('option')[0]).toHaveTextContent(/Mumbai/);
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0]!.id);
  });

  it('selects by IATA code with Enter and submits the code', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'From' }), 'BLR{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('BLR');
    expect(hidden().value).toBe('BLR');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('moves the active option with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'From' });
    await user.type(box, 'a');
    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(1);
    await user.keyboard('{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1]!.id);
    await user.keyboard('{ArrowUp}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0]!.id);
  });

  it('Escape closes the list and restores the previous selection', async () => {
    const user = userEvent.setup();
    render(<Harness initial="DEL" />);
    const box = screen.getByRole('combobox', { name: 'From' });
    await user.clear(box);
    await user.type(box, 'pat');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveValue('Delhi');
    expect(hidden().value).toBe('DEL');
  });

  it('announces when nothing matches', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'From' }), 'zzzz');
    expect(screen.getByText('No matching airports')).toBeInTheDocument();
  });
});
