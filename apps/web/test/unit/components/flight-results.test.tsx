// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { FareOfferDto, FareResponse, FlightSearchResponse, ItineraryDto } from '@ft/contracts';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  duration,
  filterFlights,
  isFiltered,
  JourneyBreakdown,
  LayoverBlock,
  layoverNote,
  layoversOf,
  layoverText,
  longestLayover,
  optionStats,
  slotOf,
  FlightResults,
  itineraryKey,
  lowestPrice,
  thousands,
  priceIndex,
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
    expect(
      parseFlightView({
        sort: 'fastest',
        stops: '0',
        airline: '6E,ai,6E',
        dep: 'morning,evening,noon',
        arr: 'early',
        all: '1',
      }),
    ).toEqual({
      sort: 'fastest',
      maxStops: 0,
      airlines: ['6E', 'AI'],
      dep: ['morning', 'evening'],
      arr: ['early'],
      maxLayover: null,
      showAll: true,
    });
    expect(parseFlightView({ sort: 'cheap', airline: '<x>', stops: '1' })).toEqual({
      sort: 'best',
      maxStops: 1,
      airlines: [],
      dep: [],
      arr: [],
      maxLayover: null,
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

  it('filters by stops, airlines (every leg) and parts of the day', () => {
    const v = parseFlightView({});
    const ids = (w: Partial<typeof v>) =>
      filterFlights([direct, late, oneStop], { ...v, ...w }).map((i) => i.id);
    expect(ids({ maxStops: 0 })).toEqual(['a', 'b']);
    expect(ids({ airlines: ['6E'] })).toEqual(['a']);
    expect(ids({ airlines: ['6E', 'AI'] })).toEqual(['a', 'b', 'c']);
    expect(ids({ dep: ['morning'] })).toEqual(['b']);
    expect(ids({ dep: ['early', 'afternoon'] })).toEqual(['a', 'c']);
    expect(ids({ arr: ['morning'] })).toEqual(['b', 'c']);
    expect(isFiltered(v)).toBe(false);
    expect(isFiltered({ ...v, arr: ['early'] })).toBe(true);
  });

  it('counts what each filter option would show, keeping the other filters', () => {
    const v = { ...parseFlightView({}), dep: ['morning' as const] };
    const prices = new Map([
      ['AI1', 4200],
      ['6E1', 3900],
    ]);
    // Departure options ignore the departure filter itself...
    expect(
      optionStats(
        [direct, late, oneStop],
        v,
        'dep',
        (i) => i.legs[0]!.departTime < '12:00',
        prices,
      ),
    ).toEqual({ count: 2, lowest: 4200 });
    // ...but other options respect it.
    expect(optionStats([direct, late, oneStop], v, 'stops', (i) => i.stops === 0, prices)).toEqual({
      count: 1,
      lowest: 4200,
    });
    expect(slotOf('05:59')).toBe('early');
    expect(slotOf('18:00')).toBe('evening');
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

const fareSource = {
  name: 'Google Flights via SerpApi',
  url: 'https://www.google.com/travel/flights',
};
const notConnected: FareResponse = {
  status: 'not-connected',
  source: fareSource,
  currency: 'INR',
  retrievedAt: null,
  insights: null,
  offers: [],
};
const offer = (
  key: string,
  price: number | null,
  dep: string,
  arr: string,
  stops = 0,
): FareOfferDto => ({
  key,
  price,
  stops,
  durationMin: 60,
  legs: key.split('+').map((k) => ({
    flightNumber: `${k.slice(0, 2)} ${k.slice(2)}`,
    airline: 'IndiGo',
    from: 'GOI',
    to: 'HYD',
    departDate: '2027-01-20',
    departTime: dep,
    arriveDate: '2027-01-20',
    arriveTime: arr,
    durationMin: 60,
    aircraft: '',
  })),
});
const priced: FareResponse = {
  ...notConnected,
  status: 'ok',
  retrievedAt: '2026-12-15T13:10:00Z',
  insights: { lowest: 4054, level: 'typical', typicalLow: 2850, typicalHigh: 5700 },
  offers: [
    offer('6E1', 4582, '13:30', '14:30'), // scheduled itinerary "a" and "c"'s first leg share 6E 1
    offer('6E6631', 4054, '09:00', '10:20'), // not in the timetable
  ],
};

describe('prices', () => {
  it('shortens large rupee amounts for phones', () => {
    expect(thousands(23500)).toBe('23.5k');
    expect(thousands(62000)).toBe('62k');
    expect(thousands(10049)).toBe('10k');
  });

  it('finds the lowest known price, or none', () => {
    expect(lowestPrice(priced)).toBe(4054);
    expect(lowestPrice(null)).toBeNull();
    expect(
      lowestPrice({ ...priced, offers: priced.offers.map((o) => ({ ...o, price: null })) }),
    ).toBeNull();
    expect(lowestPrice({ ...priced, status: 'limit-reached' })).toBeNull();
  });

  it('index prices by the flights of an itinerary', () => {
    expect(itineraryKey(direct)).toBe('6E1');
    expect(itineraryKey(oneStop)).toBe('6E1+AI1');
    expect(priceIndex(priced).get('6E1')).toBe(4582);
    expect(priceIndex(notConnected).size).toBe(0);
  });
  it('sorts cheapest first, unknown prices last', () => {
    const prices = new Map([
      ['AI1', 3000],
      ['6E1', 4582],
    ]);
    expect(sortFlights([direct, late, oneStop], 'cheapest', prices).map((i) => i.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });
});

describe('<FlightResults>', () => {
  it('shows live prices, the price level, Google-only flights and timetable differences', () => {
    render(
      <FlightResults
        data={base}
        view={parseFlightView({})}
        hrefFor={() => '/search'}
        fares={priced}
      />,
    );
    // One insight line: how prices compare and the usual range (the cheapest is on its tab).
    expect(screen.getByText('₹2,850–5,700')).toBeInTheDocument();
    expect(screen.getByText(/for this day/).closest('p')).toHaveTextContent(
      'Prices are typical for this day. Usually ₹2,850–5,700.',
    );
    expect(screen.getAllByText('₹4,054').length).toBeGreaterThan(1); // Cheapest tab + its row
    // The lowest row price is marked once, in green.
    expect(screen.getAllByText('Lowest')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Cheapest\s*₹4,054/ })).toBeInTheDocument();
    expect(screen.getAllByText('₹4,582').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No price').length).toBe(2);
    expect(screen.getByRole('heading', { name: 'More on Google Flights' })).toBeInTheDocument();
    expect(screen.getByText('6E 6631')).toBeInTheDocument();
    expect(screen.getByText(/Google Flights lists 6E 1 13:30–14:30/)).toBeInTheDocument();
  });

  it('says prices are loading, paused or unavailable, never guessed', () => {
    render(
      <FlightResults data={base} view={parseFlightView({})} hrefFor={() => '/'} fares={null} />,
    );
    expect(screen.getByText(/Checking today/)).toBeInTheDocument();
    cleanup();
    render(
      <FlightResults
        data={base}
        view={parseFlightView({ sort: 'cheapest' })}
        hrefFor={() => '/'}
        fares={{ ...notConnected, status: 'limit-reached' }}
      />,
    );
    expect(screen.getByText('Live prices are paused for today.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Cheapest/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^Best/ })).toHaveAttribute('aria-current', 'true');
  });

  it('lists Google Flights options for a route abroad, cheapest first', () => {
    const intl = { ...base, coverage: 'international' as const, itineraries: [] };
    render(
      <FlightResults data={intl} view={parseFlightView({})} hrefFor={() => '/'} fares={priced} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 options on Google Flights, cheapest first',
    );
    // Row prices only: the ₹199 in the note is our own per-seat fee.
    const rows = screen.getAllByRole('listitem');
    const prices = rows.map((li) => within(li).getAllByText(/^₹[\d,]+$/)[0]!.textContent);
    expect(prices.slice(0, 2)).toEqual(['₹4,054', '₹4,582']);
  });

  it('shows the summary, every option, a self-transfer warning and no prices', () => {
    render(
      <FlightResults
        data={base}
        view={parseFlightView({})}
        hrefFor={() => '/search'}
        fares={notConnected}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      '2 direct flights this day · 14 a week (IndiGo 14) · 514 km',
    );
    expect(document.querySelectorAll('li details')).toHaveLength(3);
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
        fares={notConnected}
      />,
    );
    expect(screen.getByText('International flights need live data')).toBeInTheDocument();
    cleanup();
    render(
      <FlightResults
        data={{ ...base, coverage: 'outside-dates', itineraries: [] }}
        view={parseFlightView({})}
        hrefFor={() => '/'}
        fares={notConnected}
      />,
    );
    expect(screen.getByText(/covers .*25 October 2026/)).toBeInTheDocument();
  });
});

describe('layovers', () => {
  const fastStop = {
    ...oneStop,
    id: 'd',
    connections: [{ ...oneStop.connections[0]!, waitMin: 95 }],
  };

  it('reads layovers from timetable journeys and from Google offers (leg times)', () => {
    expect(layoversOf(fastStop)).toEqual([{ airport: 'BOM', city: 'BOM', min: 95 }]);
    const offer = {
      legs: [
        {
          from: 'DED',
          departDate: '2027-01-20',
          departTime: '22:30',
          arriveDate: '2027-01-20',
          arriveTime: '23:20',
        },
        {
          from: 'DEL',
          departDate: '2027-01-21',
          departTime: '00:10',
          arriveDate: '2027-01-21',
          arriveTime: '02:20',
        },
      ],
    };
    // Crosses midnight: 23:20 to 00:10 the next day is 50 minutes.
    expect(layoversOf(offer)).toEqual([{ airport: 'DEL', city: 'DEL', min: 50 }]);
    expect(layoverText([...layoversOf(offer), { airport: 'BOM', city: 'BOM', min: 125 }])).toBe(
      '50m in DEL, 2h 05m in BOM',
    );
    expect(longestLayover([])).toBe(0);
  });

  it('calls under an hour short and over six hours long', () => {
    expect(layoverNote(59)).toBe('short');
    expect(layoverNote(60)).toBeNull();
    expect(layoverNote(360)).toBeNull();
    expect(layoverNote(361)).toBe('long');
  });

  it('filters by the longest wait, always keeping direct flights', () => {
    expect(parseFlightView({ lay: '120' }).maxLayover).toBe(120);
    expect(parseFlightView({ lay: '999' }).maxLayover).toBeNull();
    const v = { ...parseFlightView({}), maxLayover: 120 as const };
    expect(filterFlights([direct, oneStop, fastStop], v).map((i) => i.id)).toEqual(['a', 'd']);
    expect(isFiltered(v)).toBe(true);
  });

  it('shows each layover in the detail with a total of flying and waiting time', () => {
    render(
      <>
        <LayoverBlock city="Delhi" airport="DEL" min={40} kind="same-airline" />
        <JourneyBreakdown it={{ durationMin: 275, connections: fastStop.connections }} />
      </>,
    );
    expect(screen.getByText(/layover in Delhi \(DEL\)/)).toHaveTextContent(
      '40m layover in Delhi (DEL)',
    );
    expect(screen.getByText(/Short connection/)).toBeInTheDocument();
    expect(screen.getByText(/in all/)).toHaveTextContent(
      '4h 35m in all: 3h 00m flying, 1h 35m waiting.',
    );
  });
});
