// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomNav } from '@/components/layout/bottom-nav';
import { UnreadBadgeView } from '@/components/layout/unread-badge';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));

afterEach(cleanup);

const icons = {
  '/': <svg data-testid="icon-flights" />,
  '/explore': <svg />,
  '/groups': <svg />,
  '/dashboard/notifications': <svg />,
  '/dashboard': <svg />,
};

describe('<BottomNav>', () => {
  it('renders the five destinations with the server-rendered icons and marks the active one', () => {
    nav.pathname = '/search';
    render(<BottomNav icons={icons} alertsBadge={<UnreadBadgeView count={3} />} />);
    expect(screen.getAllByRole('link')).toHaveLength(5);
    // The label comes first, then the count (it used to read ", 3 unread Alerts").
    expect(screen.getByRole('link', { name: /Alerts/ })).toHaveAccessibleName(
      /^Alerts,\s*3 unread$/,
    );
    const flights = screen.getByRole('link', { name: 'Flights' });
    expect(flights).toHaveAttribute('aria-current', 'page');
    expect(flights).toContainElement(screen.getByTestId('icon-flights'));
    expect(screen.getByRole('link', { name: 'Account' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Groups' })).not.toHaveAttribute('aria-current');
  });

  it('renders the same structure on every route, so a late hydration never mismatches', () => {
    // Group detail and admin pages hide it with CSS (data-replaces-bottom-nav), not by
    // returning null: the nav hydrates inside a Suspense boundary, possibly after a fast client
    // navigation has already changed the pathname.
    nav.pathname = '/groups/abc';
    render(<BottomNav icons={icons} />);
    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveAttribute('data-bottom-nav');
    expect(screen.getAllByRole('link')).toHaveLength(5);
  });

  it('shows no badge for zero and caps large counts at 99+', () => {
    const { rerender, container } = render(<UnreadBadgeView count={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<UnreadBadgeView count={250} />);
    expect(container).toHaveTextContent('99+');
  });

  it('hydrates without a mismatch when a fast client navigation changed the pathname first', async () => {
    // Server HTML rendered for /search; before the nav's Suspense boundary hydrates, the user
    // already navigated to a group page (the race seen in the Chrome E2E run).
    nav.pathname = '/search';
    const html = renderToString(<BottomNav icons={icons} initialPathname="/search" />);
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    nav.pathname = '/groups/abc';
    const recoverable = vi.fn();
    await act(async () => {
      hydrateRoot(host, <BottomNav icons={icons} initialPathname="/search" />, {
        onRecoverableError: recoverable,
      });
    });
    expect(recoverable).not.toHaveBeenCalled();
    // After hydration it follows the live pathname: Groups is active, Flights no longer.
    expect(screen.getByRole('link', { name: 'Flights' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Groups' })).toHaveAttribute('aria-current', 'page');
    host.remove();
  });
});
