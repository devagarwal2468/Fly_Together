// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GroupCard } from '@/components/groups/group-card';
import { cityPhoto } from '@/lib/images';
import type { Group } from '@/lib/server/api/schemas';
import fixture from '../../fixtures/group.json';

afterEach(cleanup);

/** A real API response (demo data) saved from the groups service. */
const group = fixture as unknown as Group;

describe('GroupCard', () => {
  it('names the route and the title in the link, so the photo can stay decorative', () => {
    render(<GroupCard group={group} />);
    const link = screen.getByRole('link', { name: /Bengaluru to Delhi: Diwali 2027/ });
    expect(link).toHaveAttribute('href', `/groups/${group.id}`);
  });

  it('shows the destination photo with empty alt, or the branded fallback when there is none', () => {
    const { container } = render(<GroupCard group={group} />);
    const img = container.querySelector('img');
    if (cityPhoto(group.destinationCode)) {
      expect(img).not.toBeNull();
      expect(img).toHaveAttribute('alt', '');
    } else {
      expect(container.querySelector('[data-fallback-photo]')).not.toBeNull();
    }
    const none = render(<GroupCard group={{ ...group, destinationCode: 'ZZZ' }} />);
    expect(none.container.querySelector('[data-fallback-photo]')).not.toBeNull();
  });

  it('keeps the demo label, the status and a Join link to the join form', () => {
    render(<GroupCard group={group} />);
    expect(screen.getByText('Demo data')).toBeInTheDocument();
    expect(screen.getAllByText('Minimum reached').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Join group' })).toHaveAttribute(
      'href',
      `/groups/${group.id}#join`,
    );
  });

  it('says one way when there is no return date', () => {
    render(<GroupCard group={group} layout="row" />);
    expect(screen.getByText('one way')).toBeInTheDocument();
  });
});
