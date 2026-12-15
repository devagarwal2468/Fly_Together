// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DisclosureMenu } from '@/components/ui/disclosure-menu';

afterEach(cleanup);

function setup() {
  render(
    <div>
      <p>Outside</p>
      <DisclosureMenu>
        <summary>All airlines</summary>
        <a href="#ix">Air India Express</a>
      </DisclosureMenu>
    </div>,
  );
  const details = screen.getByText('All airlines').closest('details')!;
  details.open = true;
  return details;
}

describe('<DisclosureMenu>', () => {
  it('closes when an item is chosen', () => {
    const d = setup();
    fireEvent.click(screen.getByText('Air India Express'));
    expect(d.open).toBe(false);
  });

  it('closes on a click outside and on Escape, not on a click inside', () => {
    const d = setup();
    fireEvent.pointerDown(screen.getByText('All airlines'));
    expect(d.open).toBe(true);
    fireEvent.pointerDown(screen.getByText('Outside'));
    expect(d.open).toBe(false);
    d.open = true;
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(d.open).toBe(false);
    expect(screen.getByText('All airlines')).toHaveFocus();
  });
});
