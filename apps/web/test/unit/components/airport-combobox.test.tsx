// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AirportCombobox } from '@/components/search/airport-combobox';
import type { Place } from '@/lib/places';
import { installNativeUiShims, resetNativeUiShims } from './native-ui-shims';

beforeAll(installNativeUiShims);
afterEach(() => {
  cleanup();
  resetNativeUiShims();
  vi.unstubAllGlobals();
});

function Harness() {
  const [v, setV] = useState<Place | null>(null);
  return (
    <form aria-label="f">
      <AirportCombobox label="To" name="to" value={v} onChange={setV} />
    </form>
  );
}

const hidden = () => document.querySelector<HTMLInputElement>('input[type="hidden"][name="to"]')!;
const london = {
  places: [
    {
      kind: 'metro',
      key: 'LON',
      name: 'London',
      country: 'GB',
      airports: [
        {
          code: 'LHR',
          name: 'London Heathrow Airport',
          city: 'London',
          country: 'GB',
          countryName: 'United Kingdom',
          metro: 'LON',
        },
        {
          code: 'LGW',
          name: 'London Gatwick Airport',
          city: 'London',
          country: 'GB',
          countryName: 'United Kingdom',
          metro: 'LON',
        },
      ],
    },
    {
      kind: 'airport',
      airport: {
        code: 'LHR',
        name: 'London Heathrow Airport',
        city: 'London',
        country: 'GB',
        countryName: 'United Kingdom',
        metro: 'LON',
      },
    },
  ],
};

describe('<AirportCombobox>', () => {
  it('shows popular airports before typing', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'To' }));
    expect(screen.getByText('Popular')).toBeInTheDocument();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toContainEqual(
      expect.stringMatching(/^Goa/),
    );
  });

  it('asks /api/airports and submits every airport of a city', async () => {
    const fetchMock = vi.fn(
      async (_url: string) => new Response(JSON.stringify(london), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'To' }), 'lond');
    await waitFor(() =>
      expect(screen.getAllByRole('option')[0]).toHaveTextContent(/All airports · LHR, LGW/),
    );
    expect(String(fetchMock.mock.calls.at(-1)![0])).toBe('/api/airports?q=lond&limit=8');
    await user.keyboard('{Enter}');
    expect(hidden().value).toBe('LHR,LGW');
    expect(screen.getByRole('combobox', { name: 'To' })).toHaveValue('London');
  });

  it('falls back to the bundled Indian airports when the API fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox', { name: 'To' }), 'patna');
    await waitFor(() => expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-busy'));
    expect(screen.getAllByRole('option')[0]).toHaveTextContent(/Patna/);
    await user.keyboard('{Enter}');
    expect(hidden().value).toBe('PAT');
  });
});
