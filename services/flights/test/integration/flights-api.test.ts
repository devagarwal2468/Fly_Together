import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FlightSearchResponse, PlaceDto } from '@ft/contracts';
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
