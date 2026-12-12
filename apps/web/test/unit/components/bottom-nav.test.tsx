// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomNav } from '@/components/layout/bottom-nav';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));

afterEach(cleanup);

const icons = {
  '/': <svg data-testid="icon-explore" />,
  '/dashboard': <svg />,
  '/dashboard/notifications': <svg />,
  '/dashboard/profile': <svg />,
};

describe('<BottomNav>', () => {
  it('renders the four destinations with the server-rendered icons and marks the active one', () => {
    nav.pathname = '/search';
    render(<BottomNav icons={icons} unread={3} />);
    expect(screen.getAllByRole('link')).toHaveLength(4);
    expect(screen.getByRole('link', { name: /Alerts/ })).toHaveAccessibleName(/3\s*unread/);
    const explore = screen.getByRole('link', { name: 'Explore' });
    expect(explore).toHaveAttribute('aria-current', 'page');
    expect(explore).toContainElement(screen.getByTestId('icon-explore'));
    expect(screen.getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current');
  });

  it('is replaced by the action bar on group detail pages', () => {
    nav.pathname = '/groups/abc';
    const { container } = render(<BottomNav icons={icons} />);
    expect(container).toBeEmptyDOMElement();
  });
});
