import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CalendarResponse, ExploreResponse, FlightSearchResponse, PlaceDto } from '@ft/contracts';
import { silentLogger } from '@ft/platform/testing';
import { buildApp } from '../../src/app';
import { loadBundledData } from '../../src/data';

/** The real bundled data (OurAirports + DGCA Winter 2026), through the HTTP API. */
let app: FastifyInstance;
beforeAll(async () => {
  app = await buildApp({ logger: silentLogger(), data: loadBundledData() });
  await app.ready();
});
afterAll(async () => {
  await app.close();
});

const get = (url: string) => app.inject({ method: 'GET', url });

describe('GET /airports/search', () => {
  it('suggests Goa (both airports) first for "goa"', async () => {
    const res = await get('/airports/search?q=goa');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
    const places = (res.json() as { places: unknown[] }).places.map((p) => PlaceDto.parse(p));
    expect(places[0]).toMatchObject({ kind: 'metro', key: 'GOA', name: 'Goa' });
    expect(places[0]?.kind === 'metro' && places[0].airports.map((a) => a.code)).toEqual([
      'GOI',
      'GOX',
    ]);
  });

  it('finds airports outside India too', async () => {
    const res = await get('/airports/search?q=dubai&limit=3');
    const places = (res.json() as { places: PlaceDto[] }).places;
    expect(places.length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(places)).toContain('"DXB"');
  });

  it('validates the query', async () => {
    expect((await get('/airports/search')).statusCode).toBe(400);
    expect((await get('/airports/search?q=goa&limit=99')).statusCode).toBe(400);
  });
});

describe('GET /airports/:code', () => {
  it('returns one airport, or 404', async () => {
    const res = await get('/airports/hyd');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ code: 'HYD', city: 'Hyderabad', country: 'IN' });
    expect((await get('/airports/ZZQ')).statusCode).toBe(404);
    expect((await get('/airports/TOOLONG')).statusCode).toBe(400);
  });
});

describe('GET /flights/search', () => {
  it('lists the direct Goa → Hyderabad flights with the weekly count per airline', async () => {
    const res = await get('/flights/search?from=GOI,GOX&to=HYD&date=2026-12-16');
    expect(res.statusCode).toBe(200);
    const body = FlightSearchResponse.parse(res.json());
    expect(body.coverage).toBe('covered');
    expect(body.fares.status).toBe('not-connected');
    expect(body.source.name).toBe('DGCA approved domestic schedule');
    // Week of Monday 14 Dec 2026: 36 from Dabolim + 42 from Mopa (counted independently).
    expect(body.summary.directPerWeek).toBe(78);
    expect(body.summary.airlines.map((a) => a.name)).toEqual(['IndiGo', 'Air India Express']);
    const direct = body.itineraries.filter((i) => i.stops === 0);
    expect(direct.length).toBe(body.summary.directThatDay);
    expect(direct.length).toBeGreaterThanOrEqual(10);
    expect(body.itineraries[0]?.tags).toContain('best');
    const first = direct.find((i) => i.legs[0]?.flightNumber === '6E 744');
    expect(first?.legs[0]).toMatchObject({
      from: 'GOI',
      to: 'HYD',
      departDate: '2026-12-16',
      departTime: '07:15',
      airlineName: 'IndiGo',
    });
  });

  it('finds connections where no direct flight exists (Darbhanga → Thiruvananthapuram)', async () => {
    const body = FlightSearchResponse.parse(
      (await get('/flights/search?from=DBR&to=TRV&date=2027-01-20')).json(),
    );
    expect(body.summary.directPerWeek).toBe(0);
    expect(body.itineraries.length).toBeGreaterThan(0);
    for (const i of body.itineraries) {
      expect(i.stops).toBeGreaterThanOrEqual(1);
      expect(i.connections).toHaveLength(i.stops);
      for (const c of i.connections) {
        expect(c.waitMin).toBeGreaterThanOrEqual(
          c.kind === 'self-transfer' ? 180 : c.kind === 'through' ? 0 : 75,
        );
      }
    }
    expect(
      (await get('/flights/search?from=DBR&to=TRV&date=2027-01-20&maxStops=0')).json(),
    ).toMatchObject({ itineraries: [] });
  });

  it('says so instead of inventing flights for international trips and dates outside the season', async () => {
    const intl = FlightSearchResponse.parse(
      (await get('/flights/search?from=DEL&to=DXB&date=2027-01-20')).json(),
    );
    expect(intl.coverage).toBe('international');
    expect(intl.itineraries).toEqual([]);
    expect(intl.summary.distanceKm).toBeGreaterThan(2000);
    const later = FlightSearchResponse.parse(
      (await get('/flights/search?from=DEL&to=BOM&date=2027-06-01')).json(),
    );
    expect(later.coverage).toBe('outside-dates');
    expect(later.itineraries).toEqual([]);
  });

  it('rejects unknown or identical airports and bad dates', async () => {
    const unknown = await get('/flights/search?from=ZZQ&to=HYD&date=2027-01-20');
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    expect((await get('/flights/search?from=HYD&to=HYD&date=2027-01-20')).statusCode).toBe(400);
    expect((await get('/flights/search?from=GOI&to=HYD&date=2027-02-30')).statusCode).toBe(400);
    expect((await get('/flights/search?from=GOI&to=HYD')).statusCode).toBe(400);
    expect(
      (await get('/flights/search?from=A,B,C,D,E,F,G&to=HYD&date=2027-01-20')).statusCode,
    ).toBe(400);
  });

  it('answers a repeated search from memory', async () => {
    const url = '/flights/search?from=PAT&to=GOI,GOX&date=2027-01-21';
    const a = await get(url);
    const t0 = performance.now();
    const b = await get(url);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(b.body).toBe(a.body);
  });
});

describe('health and source', () => {
  it('is ready and names its sources', async () => {
    expect((await get('/health/ready')).statusCode).toBe(200);
    const res = await get('/flights/source');
    expect(res.json()).toMatchObject({
      schedule: { publishedDate: '2026-10-22' },
    });
    expect((res.json() as { airports: number }).airports).toBeGreaterThan(4000);
  });
});

describe('GET /flights/fares', () => {
  it('says "not connected" when no fare source is configured', async () => {
    const res = await get('/flights/fares?from=GOI,GOX&to=HYD&date=2099-01-01');
    // Dates far ahead are refused before any fare search is spent.
    expect(res.statusCode).toBe(400);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const ok = await get(`/flights/fares?from=GOI,GOX&to=HYD&date=${today}`);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'not-connected', offers: [] });
    expect(ok.headers['cache-control']).toBe('no-store');
  });

  it('refuses unknown airports, same airports and past dates without searching', async () => {
    expect((await get('/flights/fares?from=ZZZ&to=HYD&date=2027-01-20')).statusCode).toBe(400);
    expect((await get('/flights/fares?from=HYD&to=HYD&date=2027-01-20')).statusCode).toBe(400);
    expect((await get('/flights/fares?from=GOI&to=HYD&date=2020-01-01')).statusCode).toBe(400);
  });

  it('serves live prices from the configured source', async () => {
    const quote = vi.fn(async () => ({
      insights: { lowest: 4054, level: 'typical', typicalLow: 2850, typicalHigh: 5700 },
      offers: [],
    }));
    const live = await buildApp({
      logger: silentLogger(),
      data: loadBundledData(),
      fareSource: { quote, searchesLeft: async () => 200 },
    });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const res = await live.inject({
      method: 'GET',
      url: `/flights/fares?from=GOI,GOX&to=HYD&date=${today}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', insights: { lowest: 4054 } });
    expect(quote).toHaveBeenCalledWith(['GOI', 'GOX'], ['HYD'], today);
    await live.close();
  });

  it('lists recently checked prices as deals, with city names, without a new search', async () => {
    const quote = vi.fn(async () => ({
      insights: { lowest: 27176, level: 'low', typicalLow: 30000, typicalHigh: 62000 },
      offers: [],
    }));
    const live = await buildApp({
      logger: silentLogger(),
      data: loadBundledData(),
      fareSource: { quote, searchesLeft: async () => 200 },
    });
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() + 10 * 86_400_000),
    );
    expect((await live.inject({ method: 'GET', url: '/flights/deals' })).json()).toEqual({
      deals: [],
    });
    await live.inject({ method: 'GET', url: `/flights/fares?from=DEL&to=LHR&date=${date}` });
    const res = await live.inject({ method: 'GET', url: '/flights/deals' });
    expect(res.statusCode).toBe(200);
    expect(res.json().deals).toEqual([
      expect.objectContaining({
        from: ['DEL'],
        to: ['LHR'],
        fromCity: 'Delhi',
        toCity: 'London',
        date,
        lowest: 27176,
        belowTypicalBy: 30000 - 27176,
      }),
    ]);
    expect(quote).toHaveBeenCalledTimes(1);
    await live.close();
  });
});

describe('GET /airports/search: states and countries', () => {
  const places = async (q: string) =>
    (
      (await get(`/airports/search?q=${encodeURIComponent(q)}`)).json() as { places: unknown[] }
    ).places.map((p) => PlaceDto.parse(p));

  it('offers a whole Indian state with its busiest airports', async () => {
    const [first] = await places('Bihar');
    expect(first).toMatchObject({ kind: 'region', code: 'IN-BR', name: 'Bihar', country: 'IN' });
    expect(first?.kind === 'region' && first.airports.map((a) => a.code)).toContain('PAT');
    expect((await places('Uttarakhand'))[0]).toMatchObject({ kind: 'region', code: 'IN-UT' });
    expect((await places('kerala'))[0]).toMatchObject({ kind: 'region', code: 'IN-KL' });
  });

  it('offers a whole country, and USA means the country', async () => {
    expect((await places('Thailand'))[0]).toMatchObject({ kind: 'country', code: 'TH' });
    expect((await places('USA'))[0]).toMatchObject({ kind: 'country', code: 'US' });
  });

  it('files Pantnagar under Uttarakhand (OurAirports says Uttar Pradesh)', async () => {
    const [first] = await places('Uttarakhand');
    expect(first?.kind === 'region' && first.airports.map((a) => a.code)).toContain('PGH');
  });
});

describe('GET /flights/explore', () => {
  it('lists the Bihar cities reachable from Delhi with schedule facts', async () => {
    const res = await get('/flights/explore?from=DEL&to=IN-BR&date=2027-01-12');
    expect(res.statusCode).toBe(200);
    const body = ExploreResponse.parse(res.json());
    expect(body.area).toEqual({ kind: 'region', code: 'IN-BR', name: 'Bihar' });
    const patna = body.destinations.find((d) => d.codes.includes('PAT'));
    expect(patna?.city).toBe('Patna');
    expect(patna?.schedule?.directPerWeek).toBeGreaterThan(0);
    expect(patna?.schedule?.fewestStops).toBe(0);
    expect(patna?.price).toBeNull();
    // Busiest first.
    const weekly = body.destinations.map((d) => d.schedule?.directPerWeek ?? -1);
    expect([...weekly].sort((a, b) => b - a)).toEqual(weekly);
  });

  it('explores anywhere: Indian cities with schedule data, popular cities abroad without', async () => {
    const body = ExploreResponse.parse(
      (await get('/flights/explore?from=DEL&to=anywhere&date=2027-01-12')).json(),
    );
    expect(body.destinations.length).toBeGreaterThan(80);
    expect(body.destinations.some((d) => d.codes.includes('DEL'))).toBe(false);
    const goa = body.destinations.find((d) => d.key === 'GOA');
    expect(goa?.codes.sort()).toEqual(['GOI', 'GOX']);
    expect(body.destinations.find((d) => d.codes.includes('DXB'))?.schedule).toBeNull();
  });

  it('rejects an unknown area or code', async () => {
    expect((await get('/flights/explore?from=DEL&to=XX&date=2027-01-12')).statusCode).toBe(404);
    expect((await get('/flights/explore?from=DEL&to=bad!&date=2027-01-12')).statusCode).toBe(400);
  });

  it('shows a price only when one was already fetched, and never searches for one', async () => {
    const quote = vi.fn(async () => ({
      insights: { lowest: 5123, level: 'typical', typicalLow: 4500, typicalHigh: 8000 },
      offers: [],
    }));
    const live = await buildApp({
      logger: silentLogger(),
      data: loadBundledData(),
      fareSource: { quote, searchesLeft: async () => 200 },
    });
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() + 20 * 86_400_000),
    );
    const explore = async () =>
      ExploreResponse.parse(
        (
          await live.inject({
            method: 'GET',
            url: `/flights/explore?from=DEL&to=IN-BR&date=${date}`,
          })
        ).json(),
      );
    expect((await explore()).destinations.every((d) => d.price === null)).toBe(true);
    expect(quote).not.toHaveBeenCalled();
    await live.inject({ method: 'GET', url: `/flights/fares?from=DEL&to=PAT&date=${date}` });
    const patna = (await explore()).destinations.find((d) => d.codes.join() === 'PAT');
    expect(patna?.price?.lowest).toBe(5123);
    expect(quote).toHaveBeenCalledTimes(1);

    const cal = CalendarResponse.parse(
      (
        await live.inject({
          method: 'GET',
          url: `/flights/calendar?from=DEL&to=PAT&start=${date}&days=3`,
        })
      ).json(),
    );
    expect(cal.days[0]).toMatchObject({ date, lowest: 5123, level: 'typical' });
    expect(cal.days[1]?.lowest).toBeNull();
    expect(quote).toHaveBeenCalledTimes(1);
    await live.close();
  });
});

describe('GET /flights/calendar', () => {
  it('counts direct flights per day in the season and nothing outside it', async () => {
    const res = await get('/flights/calendar?from=DEL&to=BOM&start=2027-03-26&days=4');
    expect(res.statusCode).toBe(200);
    const { days } = CalendarResponse.parse(res.json());
    expect(days.map((d) => d.date)).toEqual([
      '2027-03-26',
      '2027-03-27',
      '2027-03-28',
      '2027-03-29',
    ]);
    expect(days[0]?.direct).toBeGreaterThan(10);
    expect(days[0]?.fastestDirectMin).toBeGreaterThan(90);
    expect(days[2]?.direct).toBeNull(); // the winter season ends on 27 March
    expect(days.every((d) => d.lowest === null)).toBe(true);
  });

  it('has no schedule data abroad', async () => {
    const { days } = CalendarResponse.parse(
      (await get('/flights/calendar?from=DEL&to=DXB&start=2027-01-12&days=2')).json(),
    );
    expect(days.every((d) => d.direct === null)).toBe(true);
  });
});

describe('slow "direct" flights', () => {
  it('flags a direct flight far slower than its distance (it probably lands on the way)', async () => {
    const body = FlightSearchResponse.parse(
      (await get('/flights/search?from=JAI&to=DEL&date=2027-01-16&maxStops=0')).json(),
    );
    const legs = body.itineraries.flatMap((i) => i.legs);
    expect(legs.find((l) => l.flightNumber === 'IX 1370')).toMatchObject({
      durationMin: 320,
      mayStop: true,
    });
    // An ordinary 45–70 minute Jaipur–Delhi flight is not flagged.
    expect(legs.filter((l) => l.durationMin <= 70).every((l) => l.mayStop === undefined)).toBe(
      true,
    );
  });
});
