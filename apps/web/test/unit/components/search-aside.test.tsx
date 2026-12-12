// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SearchAside } from '@/components/search/search-aside';
import { TRUST_POINTS } from '@/components/landing/trust-points';

afterEach(cleanup);

describe('<SearchAside>', () => {
  it('is a labelled complementary region offering to start a group for the searched route', () => {
    render(<SearchAside route="Bengaluru → Delhi" startHref="/groups/new?from=BLR&to=DEL" />);
    const aside = screen.getByRole('complementary', { name: /not your date/i });
    expect(aside).toHaveTextContent('Start a group for Bengaluru → Delhi');
    const link = within(aside).getByRole('link', { name: 'Start a group for this route' });
    expect(link).toHaveAttribute('href', '/groups/new?from=BLR&to=DEL');
  });

  it('repeats the same honest promises as the home page, word for word', () => {
    render(<SearchAside route="Bengaluru → Delhi" startHref="/groups/new" />);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(TRUST_POINTS.map((t) => t.text));
  });
});
