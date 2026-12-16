import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FareResponse, flightKey } from '@ft/contracts';
import { silentLogger } from '@ft/platform/testing';
import { FareService } from '../../src/fares/fare-service';
import { fileFareStore } from '../../src/fares/file-store';
import {
  FareSourceError,
  parseSerpApiAnswer,
  SerpApiFareSource,
  type FareQuote,
  type FareSource,
} from '../../src/fares/serpapi';

/** A real SerpApi answer (GOI,GOX → HYD, 20 Jan 2027, fetched 15 Dec 2026), trimmed to used fields. */
const fixture = JSON.parse(
  readFileSync(path.join(__dirname, '../fixtures/serpapi-goi-hyd-2027-01-20.json'), 'utf8'),
) as unknown;

describe('flightKey', () => {
  it('normalises spacing, case and leading zeros', () => {
    expect(flightKey('6E 0374')).toBe('6E374');
    expect(flightKey('6e374')).toBe('6E374');
    expect(flightKey('AI 3317')).toBe('AI3317');
  });
});

describe('parseSerpApiAnswer', () => {
  const q = parseSerpApiAnswer(fixture);
  it('keeps every offer in Google order with prices in rupees', () => {
    expect(q.offers).toHaveLength(13);
    expect(q.offers[0]).toMatchObject({ key: '6E6631', price: 4054, stops: 0, durationMin: 80 });
    expect(q.offers[0]!.legs[0]).toMatchObject({
      from: 'GOX',
      to: 'HYD',
      departDate: '2027-01-20',
      departTime: '09:00',
      arriveTime: '10:20',
    });
  });
  it('keeps a listed flight without a price as null, never a guess', () => {
    expect(q.offers.find((o) => o.key === 'IX1279')?.price).toBeNull();
  });
  it('keys connections by all their flights', () => {
    expect(q.offers.map((o) => o.key)).toContain('IX1293+AI3317');
    expect(q.offers.find((o) => o.key === 'IX1293+AI3317')?.stops).toBe(1);
  });
  it('reads the price insights', () => {
    expect(q.insights).toEqual({
      lowest: 4054,
      level: 'typical',
      typicalLow: 2850,
      typicalHigh: 5700,
    });
  });
  it('treats "no results" as empty and other errors as failures', () => {
    expect(
      parseSerpApiAnswer({ error: "Google Flights hasn't returned any results for this query." }),
    ).toEqual({ insights: null, offers: [] });
    expect(() => parseSerpApiAnswer({ error: 'Invalid API key.' })).toThrow(FareSourceError);
  });
});

describe('SerpApiFareSource', () => {
  it('asks for one-way economy, 1 adult, INR from India, and never leaks the key in errors', async () => {
    const key = 'k'.repeat(64);
    const calls: string[] = [];
    const ok = new SerpApiFareSource({
      apiKey: key,
      fetch: (async (url: string) => {
        calls.push(url);
        return new Response(JSON.stringify(fixture), { status: 200 });
      }) as typeof fetch,
    });
    await ok.quote(['GOI', 'GOX'], ['HYD'], '2027-01-20');
    const u = new URL(calls[0]!);
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      engine: 'google_flights',
      departure_id: 'GOI,GOX',
      arrival_id: 'HYD',
      outbound_date: '2027-01-20',
      type: '2',
      adults: '1',
      currency: 'INR',
      gl: 'in',
    });
    const down = new SerpApiFareSource({
      apiKey: key,
      fetch: (async () => {
        throw new Error(`connect failed https://serpapi.com/search.json?api_key=${key}`);
      }) as typeof fetch,
    });
    const err = await down.quote(['GOI'], ['HYD'], '2027-01-20').catch((e: Error) => e);
    expect(err).toBeInstanceOf(FareSourceError);
    expect((err as Error).message).not.toContain(key);
    const bad = new SerpApiFareSource({
      apiKey: key,
      fetch: (async () => new Response('nope', { status: 401 })) as typeof fetch,
    });
    await expect(bad.searchesLeft()).rejects.toThrow('HTTP 401');
  });
});

function fakeSource(left: number | null = 200) {
  const quote: FareQuote = parseSerpApiAnswer(fixture);
  return {
    quote: vi.fn(async () => quote),
    searchesLeft: vi.fn(async () => left),
  } satisfies FareSource;
}
const opts = { logger: silentLogger(), cacheMinutes: 60, dailyLimit: 3, reserve: 10 };

describe('FareService', () => {
  it('says "not connected" without a key', async () => {
    const s = new FareService({ ...opts, source: null });
    const r = FareResponse.parse(await s.fares(['GOI'], ['HYD'], '2027-01-20'));
    expect(r).toMatchObject({ status: 'not-connected', offers: [], insights: null });
  });

  it('caches per route and date, and shares one request between concurrent searches', async () => {
    const src = fakeSource();
    let now = new Date('2026-12-15T06:00:00Z');
    const s = new FareService({ ...opts, source: src, now: () => now });
    const [a, b] = await Promise.all([
      s.fares(['GOI'], ['HYD'], '2027-01-20'),
      s.fares(['GOI'], ['HYD'], '2027-01-20'),
    ]);
    expect(src.quote).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(FareResponse.parse(a).status).toBe('ok');
    now = new Date('2026-12-15T06:59:00Z');
    await s.fares(['GOI'], ['HYD'], '2027-01-20');
    expect(src.quote).toHaveBeenCalledTimes(1);
    now = new Date('2026-12-15T07:01:00Z');
    await s.fares(['GOI'], ['HYD'], '2027-01-20');
    expect(src.quote).toHaveBeenCalledTimes(2);
  });

  it('stops at the daily limit and starts again the next IST day', async () => {
    const src = fakeSource();
    let now = new Date('2026-12-15T10:00:00Z');
    const s = new FareService({ ...opts, source: src, now: () => now });
    for (const d of ['2027-01-20', '2027-01-21', '2027-01-22'])
      expect((await s.fares(['GOI'], ['HYD'], d)).status).toBe('ok');
    expect((await s.fares(['GOI'], ['HYD'], '2027-01-23')).status).toBe('limit-reached');
    now = new Date('2026-12-15T18:31:00Z'); // 00:01 IST on the 16th
    expect((await s.fares(['GOI'], ['HYD'], '2027-01-23')).status).toBe('ok');
  });

  it('keeps the reserve of searches on the account untouched', async () => {
    const src = fakeSource(10);
    const s = new FareService({ ...opts, source: src });
    expect((await s.fares(['GOI'], ['HYD'], '2027-01-20')).status).toBe('limit-reached');
    expect(src.quote).not.toHaveBeenCalled();
  });

  it('reports a failing source as unavailable and does not cache the failure', async () => {
    const src = fakeSource();
    src.quote.mockRejectedValueOnce(new FareSourceError('down'));
    const s = new FareService({ ...opts, source: src });
    expect((await s.fares(['GOI'], ['HYD'], '2027-01-20')).status).toBe('unavailable');
    expect((await s.fares(['GOI'], ['HYD'], '2027-01-20')).status).toBe('ok');
  });
});

describe('FareService.recent', () => {
  it('lists cached future prices, low first, without searching', async () => {
    const src = fakeSource();
    let now = new Date('2026-12-15T06:00:00Z');
    const s = new FareService({ ...opts, dailyLimit: 10, source: src, now: () => now });
    await s.fares(['GOI', 'GOX'], ['HYD'], '2027-01-20');
    const low = parseSerpApiAnswer(fixture);
    src.quote.mockResolvedValueOnce({
      ...low,
      insights: { lowest: 2500, level: 'low', typicalLow: 2850, typicalHigh: 5700 },
    });
    await s.fares(['DEL'], ['PAT'], '2027-01-21');
    const calls = src.quote.mock.calls.length;
    const deals = s.recent();
    expect(src.quote.mock.calls.length).toBe(calls);
    expect(deals.map((d) => [d.to.join(','), d.lowest, d.belowTypicalBy])).toEqual([
      ['PAT', 2500, 350],
      ['HYD', 4054, 0],
    ]);
    now = new Date('2027-01-21T00:00:00Z'); // 20 Jan has passed (IST) and the cache has expired
    expect(s.recent()).toEqual([]);
  });
});

describe('FareService with a store (restarts)', () => {
  const dir = () => mkdtempSync(path.join(tmpdir(), 'fare-store-'));

  it('reuses fares fetched before a restart and keeps counting today’s searches', async () => {
    const file = path.join(dir(), 'nested', 'fare-cache.json');
    const now = () => new Date('2026-12-15T06:00:00Z');
    const first = fakeSource();
    const a = new FareService({ ...opts, source: first, now, store: fileFareStore(file) });
    await a.fares(['GOI'], ['HYD'], '2027-01-20');
    await a.fares(['GOI'], ['HYD'], '2027-01-21');
    expect(first.quote).toHaveBeenCalledTimes(2);

    // "Restart": a new service on the same file spends nothing for the cached route...
    const second = fakeSource();
    const b = new FareService({ ...opts, source: second, now, store: fileFareStore(file) });
    expect(FareResponse.parse(await b.fares(['GOI'], ['HYD'], '2027-01-20')).status).toBe('ok');
    expect(second.quote).not.toHaveBeenCalled();
    expect(b.peek(['GOI'], ['HYD'], '2027-01-21')?.lowest).toBeGreaterThan(0);
    // ...and the daily limit (3) still counts the two searches made before it.
    await b.fares(['GOI'], ['HYD'], '2027-01-22');
    expect((await b.fares(['GOI'], ['HYD'], '2027-01-23')).status).toBe('limit-reached');
    expect(second.quote).toHaveBeenCalledTimes(1);
  });

  it('forgets stale answers and yesterday’s count; ignores a damaged file', async () => {
    const file = path.join(dir(), 'fare-cache.json');
    const src = fakeSource();
    const a = new FareService({
      ...opts,
      source: src,
      now: () => new Date('2026-12-15T06:00:00Z'),
      store: fileFareStore(file),
    });
    await a.fares(['GOI'], ['HYD'], '2027-01-20');
    const nextDay = new FareService({
      ...opts,
      source: src,
      now: () => new Date('2026-12-16T06:00:00Z'),
      store: fileFareStore(file),
    });
    expect(nextDay.peek(['GOI'], ['HYD'], '2027-01-20')).toBeNull(); // older than 60 min
    writeFileSync(file, '{not json');
    expect(fileFareStore(file).load()).toBeNull();
    expect(
      () => new FareService({ ...opts, source: src, store: fileFareStore(file) }),
    ).not.toThrow();
  });
});
