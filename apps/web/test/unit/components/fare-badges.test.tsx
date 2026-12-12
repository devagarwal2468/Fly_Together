// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EstimateBadge } from '@/components/ui/fare-badges';
import { installNativeUiShims, isPopoverOpen, resetNativeUiShims } from './native-ui-shims';

beforeAll(installNativeUiShims);
afterEach(() => {
  cleanup();
  resetNativeUiShims();
});

const trigger = () => screen.getByRole('button', { name: 'Estimate: how this fare was estimated' });

describe('<EstimateBadge>', () => {
  it('is a native popover invoker with disclosure state', async () => {
    const user = userEvent.setup();
    render(<EstimateBadge basis="Lowest fare seen on airline sites" observedAt="2027-09-01" />);
    const button = trigger();
    const pop = document.getElementById(button.getAttribute('popovertarget')!)!;
    expect(pop).toHaveAttribute('popover', 'auto');
    expect(button).toHaveAttribute('aria-controls', pop.id);
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(button);
    expect(screen.getByRole('dialog', { name: 'How this is estimated' })).toBe(pop);
  });

  it('states the basis, the date checked and that airlines set the final fare', () => {
    render(
      <EstimateBadge basis="Lowest fare seen on airline sites" observedAt="2027-09-01T10:00:00Z" />,
    );
    const pop = document.getElementById(trigger().getAttribute('popovertarget')!)!;
    expect(pop).toHaveTextContent('Lowest fare seen on airline sites');
    expect(pop).toHaveTextContent(/Checked .*1 Sept?/);
    expect(pop).toHaveTextContent('Airlines set the final group fare.');
    expect(within(pop).getByRole('link', { name: 'How fares work', hidden: true })).toHaveAttribute(
      'href',
      '/how-it-works#fares',
    );
  });

  it('says when no basis is recorded', () => {
    render(<EstimateBadge basis={null} observedAt={null} />);
    const pop = document.getElementById(trigger().getAttribute('popovertarget')!)!;
    expect(pop).toHaveTextContent('The basis for this estimate has not been recorded yet.');
  });

  it('opens on click, closes on Escape and keeps focus on the trigger', async () => {
    const user = userEvent.setup();
    render(<EstimateBadge basis="Lowest fare seen" observedAt={null} />);
    const button = trigger();
    const pop = document.getElementById(button.getAttribute('popovertarget')!)!;
    await user.click(button);
    expect(isPopoverOpen(pop)).toBe(true);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    await user.tab();
    expect(screen.getByRole('link', { name: 'How fares work' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(isPopoverOpen(pop)).toBe(false);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });
});
