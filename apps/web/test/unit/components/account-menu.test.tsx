// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '@/components/layout/account-menu';
import { installNativeUiShims, isPopoverOpen, resetNativeUiShims } from './native-ui-shims';

vi.mock('@/lib/actions/auth', () => ({ logoutAction: vi.fn() }));
vi.mock('next/link', () => ({
  default: ({
    href,
    onClick,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
      }}
    />
  ),
}));

beforeAll(installNativeUiShims);
afterEach(() => {
  cleanup();
  resetNativeUiShims();
});

const setup = (isAdmin = false) => {
  render(
    <>
      <AccountMenu name="Priya Sharma" email="priya@example.com" isAdmin={isAdmin} />
      <button>after</button>
    </>,
  );
  const trigger = screen.getByRole('button', { name: 'Account menu for Priya Sharma' });
  const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
  return { trigger, panel };
};

describe('<AccountMenu> / <UserMenu>', () => {
  it('is a disclosure button controlling a native popover', async () => {
    const user = userEvent.setup();
    const { trigger, panel } = setup();
    expect(trigger).toHaveTextContent('PS');
    expect(trigger).toHaveAttribute('popovertarget', panel.id);
    expect(panel).toHaveAttribute('popover', 'auto');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(isPopoverOpen(panel)).toBe(true);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const links = within(panel)
      .getAllByRole('link')
      .map((a) => a.textContent?.trim());
    expect(links).toEqual(['My groups', 'Bookings', 'Notifications', 'Profile & privacy']);
    expect(within(panel).getByRole('button', { name: 'Sign out' })).toHaveAttribute(
      'type',
      'submit',
    );
    expect(panel).toHaveTextContent('priya@example.com');
  });

  it('shows the admin console link only to admins', async () => {
    const user = userEvent.setup();
    const { trigger, panel } = setup(true);
    await user.click(trigger);
    expect(within(panel).getByRole('link', { name: 'Admin console' })).toHaveAttribute(
      'href',
      '/admin',
    );
  });

  it('ArrowDown opens it on the first item; arrows, Home and End move; Escape returns focus', async () => {
    const user = userEvent.setup();
    const { trigger, panel } = setup();
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(isPopoverOpen(panel)).toBe(true);
    expect(within(panel).getByRole('link', { name: 'My groups' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(within(panel).getByRole('link', { name: 'Bookings' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(within(panel).getByRole('button', { name: 'Sign out' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(within(panel).getByRole('link', { name: 'My groups' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(within(panel).getByRole('button', { name: 'Sign out' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(within(panel).getByRole('link', { name: 'My groups' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(isPopoverOpen(panel)).toBe(false);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('ArrowUp opens it on the last item', async () => {
    const user = userEvent.setup();
    const { trigger, panel } = setup();
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(within(panel).getByRole('button', { name: 'Sign out' })).toHaveFocus();
  });

  it('closes after a link is followed', async () => {
    const user = userEvent.setup();
    const { trigger, panel } = setup();
    await user.click(trigger);
    await user.click(within(panel).getByRole('link', { name: 'Bookings' }));
    expect(isPopoverOpen(panel)).toBe(false);
  });

  it('closes when focus moves out of it', async () => {
    const user = userEvent.setup();
    const { trigger, panel } = setup();
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(isPopoverOpen(panel)).toBe(true);
    screen.getByRole('button', { name: 'after' }).focus();
    expect(isPopoverOpen(panel)).toBe(false);
  });
});
