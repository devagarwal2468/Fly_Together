// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { FlightSearchResponse, ItineraryDto } from '@ft/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  duration,
  filterFlights,
  FlightResults,
  parseFlightView,
  sortFlights,
} from '@/components/flights/flight-results';

afterEach(cleanup);

function it_(
  id: string,
  legs: [string, string, string, string, string, string][],
  durationMin: number,
): ItineraryDto {
  return {
    id,
    legs: legs.map(([airline, from, dep, to, arr, arrDate]) => ({
      airline,
      airlineName: airline === '6E' ? 'IndiGo' : 'Air India',
      flightNumber: `${airline} 1`,
      from,
      to,
      departDate: '2027-01-20',
      departTime: dep,
      arriveDate: arrDate,
      arriveTime: arr,
      durationMin: 60,
      aircraft: '',
    })),
    connections: legs.slice(1).map(([airline, from]) => ({
      airport: from,
      city: from,
      waitMin: 200,
      kind: airline === legs[0]![0] ? 'same-airline' : 'self-transfer',
    })),
    durationMin,
    stops: legs.length - 1,
    selfTransfer: legs.some(([a]) => a !== legs[0]![0]),
    arrivesNextDay: false,
    distanceKm: 500,
    tags: [],
  };
}

const direct = it_('a', [['6E', 'GOI', '13:35', 'HYD', '14:30', '2027-01-20']], 55);
const late = it_('b', [['AI', 'GOI', '06:00', 'HYD', '08:00', '2027-01-20']], 120);
const oneStop = it_(
  'c',
  [
    ['6E', 'GOI', '01:10', 'BOM', '02:20', '2027-01-20'],
    ['AI', 'BOM', '05:40', 'HYD', '07:00', '2027-01-20'],
  ],
  350,
);

describe('flight list helpers', () => {
  it('reads the view from the URL, ignoring junk', () => {
    expect(parseFlightView({ sort: 'fastest', stops: '0', airline: '6E', all: '1' })).toEqual({
      sort: 'fastest',
      maxStops: 0,
      airline: '6E',
      showAll: true,
    });
    expect(parseFlightView({ sort: 'cheap', airline: '<x>' })).toEqual({
      sort: 'best',
      maxStops: 2,
      airline: null,
      showAll: false,
    });
  });

  it('sorts by duration, arrival and departure; best keeps the service order', () => {
    const list = [direct, late, oneStop];
    expect(sortFlights(list, 'best')).toBe(list);
    expect(sortFlights(list, 'fastest').map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(sortFlights(list, 'earliest').map((i) => i.id)).toEqual(['c', 'b', 'a']);
    expect(sortFlights(list, 'departure').map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('filters direct-only and by airline (every leg)', () => {
    const v = parseFlightView({});
    expect(filterFlights([direct, late, oneStop], { ...v, maxStops: 0 }).map((i) => i.id)).toEqual([
      'a',
      'b',
    ]);
    expect(
      filterFlights([direct, late, oneStop], { ...v, airline: '6E' }).map((i) => i.id),
    ).toEqual(['a']);
  });

  it('formats durations', () => {
    expect(duration(55)).toBe('55m');
    expect(duration(65)).toBe('1h 05m');
  });
});

const source = {
  name: 'DGCA approved domestic schedule',
  season: 'Winter Schedule 2026',
  publishedDate: '2026-10-22',
  retrievedDate: '2026-12-15',
  url: 'https://www.dgca.gov.in/digigov-portal/',
  coversFrom: '2026-10-25',
  coversTo: '2027-03-27',
  note: '',
};
const base: FlightSearchResponse = {
  from: [],
  to: [],
  date: '2027-01-20',
  coverage: 'covered',
  source,
  summary: {
    directThatDay: 2,
    directPerWeek: 14,
    airlines: [{ code: '6E', name: 'IndiGo', directPerWeek: 14 }],
    distanceKm: 514,
  },
  itineraries: [direct, late, oneStop],
  fares: { status: 'not-connected' },
};

describe('<FlightResults>', () => {
  it('shows the summary, every option, a self-transfer warning and no prices', () => {
    render(<FlightResults data={base} view={parseFlightView({})} hrefFor={() => '/search'} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 direct flights this day · 14 a week (IndiGo 14) · 514 km',
    );
    expect(document.querySelectorAll('details')).toHaveLength(3);
    expect(screen.getByText('Self-transfer')).toBeInTheDocument();
    expect(screen.getByText(/Fares are not shown yet/)).toBeInTheDocument();
    // The only rupee amount is our own per-seat fee: no fare is ever shown.
    expect(document.body.textContent!.match(/₹[\d,]+/g)).toEqual(['₹199']);
  });

  it('explains international and out-of-season searches instead of listing nothing', () => {
    render(
      <FlightResults
        data={{ ...base, coverage: 'international', itineraries: [] }}
        view={parseFlightView({})}
        hrefFor={() => '/'}
      />,
    );
    expect(screen.getByText('International schedules are coming')).toBeInTheDocument();
    cleanup();
    render(
      <FlightResults
        data={{ ...base, coverage: 'outside-dates', itineraries: [] }}
        view={parseFlightView({})}
        hrefFor={() => '/'}
      />,
    );
    expect(screen.getByText(/covers .*25 October 2026/)).toBeInTheDocument();
  });
});
