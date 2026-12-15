import { flightKey, type FareLegDto, type FareOfferDto } from '@ft/contracts';
import { z } from 'zod';

/**
 * SerpApi's Google Flights engine (https://serpapi.com/google-flights-api): one-way, economy,
 * one adult, prices in rupees as Google shows them to a user in India. Only the fields we use are
 * validated; anything else in the answer is ignored.
 */

const Airport = z.object({ id: z.string(), time: z.string() });
const Flight = z.object({
  departure_airport: Airport,
  arrival_airport: Airport,
  duration: z.number(),
  airline: z.string().default(''),
  airplane: z.string().default(''),
  flight_number: z.string(),
});
const Offer = z.object({
  flights: z.array(Flight).min(1),
  total_duration: z.number(),
  price: z.number().optional(),
});
const Answer = z.object({
  best_flights: z.array(Offer).default([]),
  other_flights: z.array(Offer).default([]),
  price_insights: z
    .object({
      lowest_price: z.number().optional(),
      price_level: z.string().optional(),
      typical_price_range: z.array(z.number()).length(2).optional(),
    })
    .optional(),
  error: z.string().optional(),
});

export interface FareQuote {
  insights: {
    lowest: number | null;
    level: string | null;
    typicalLow: number | null;
    typicalHigh: number | null;
  } | null;
  offers: FareOfferDto[];
}

export interface FareSource {
  quote(from: string[], to: string[], date: string): Promise<FareQuote>;
  /** Searches the account may still make this month, or null if unknown. */
  searchesLeft(): Promise<number | null>;
}

export class FareSourceError extends Error {}

const split = (t: string) => {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(t);
  if (!m) throw new FareSourceError(`Unexpected time "${t}"`);
  return [m[1]!, m[2]!] as const;
};

export function parseSerpApiAnswer(json: unknown): FareQuote {
  const a = Answer.parse(json);
  if (a.error && a.best_flights.length === 0 && a.other_flights.length === 0) {
    // "Google Flights hasn't returned any results" is an empty answer, not a failure.
    if (/no results|hasn't returned any results/i.test(a.error))
      return { insights: null, offers: [] };
    throw new FareSourceError('Fare source returned an error');
  }
  const seen = new Set<string>();
  const offers: FareOfferDto[] = [];
  for (const o of [...a.best_flights, ...a.other_flights]) {
    const legs: FareLegDto[] = o.flights.map((f) => {
      const [departDate, departTime] = split(f.departure_airport.time);
      const [arriveDate, arriveTime] = split(f.arrival_airport.time);
      return {
        flightNumber: f.flight_number,
        airline: f.airline,
        from: f.departure_airport.id,
        to: f.arrival_airport.id,
        departDate,
        departTime,
        arriveDate,
        arriveTime,
        durationMin: Math.round(f.duration),
        aircraft: f.airplane,
      };
    });
    const key = legs.map((l) => flightKey(l.flightNumber)).join('+');
    if (seen.has(key)) continue;
    seen.add(key);
    offers.push({
      key,
      legs,
      durationMin: Math.round(o.total_duration),
      stops: legs.length - 1,
      price: o.price === undefined ? null : Math.round(o.price),
    });
  }
  const pi = a.price_insights;
  return {
    insights: pi
      ? {
          lowest: pi.lowest_price ?? null,
          level: pi.price_level ?? null,
          typicalLow: pi.typical_price_range?.[0] ?? null,
          typicalHigh: pi.typical_price_range?.[1] ?? null,
        }
      : null,
    offers,
  };
}

export interface SerpApiOptions {
  apiKey: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  baseUrl?: string;
}

/** The key travels only in the query string to SerpApi and is never logged or returned. */
export class SerpApiFareSource implements FareSource {
  private readonly fetch: typeof fetch;
  private readonly base: string;
  constructor(private readonly o: SerpApiOptions) {
    this.fetch = o.fetch ?? fetch;
    this.base = o.baseUrl ?? 'https://serpapi.com';
  }

  async quote(from: string[], to: string[], date: string): Promise<FareQuote> {
    const q = new URLSearchParams({
      engine: 'google_flights',
      departure_id: from.join(','),
      arrival_id: to.join(','),
      outbound_date: date,
      type: '2', // one way
      travel_class: '1', // economy
      adults: '1',
      currency: 'INR',
      gl: 'in',
      hl: 'en',
      api_key: this.o.apiKey,
    });
    const res = await this.get(`${this.base}/search.json?${q}`);
    return parseSerpApiAnswer(res);
  }

  async searchesLeft(): Promise<number | null> {
    const res = (await this.get(
      `${this.base}/account.json?${new URLSearchParams({ api_key: this.o.apiKey })}`,
    )) as { total_searches_left?: unknown };
    return typeof res.total_searches_left === 'number' ? res.total_searches_left : null;
  }

  private async get(url: string): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetch(url, { signal: AbortSignal.timeout(this.o.timeoutMs ?? 12_000) });
    } catch {
      // Never include the URL: it carries the key.
      throw new FareSourceError('Fare source did not answer');
    }
    if (!res.ok) throw new FareSourceError(`Fare source answered HTTP ${res.status}`);
    try {
      return await res.json();
    } catch {
      throw new FareSourceError('Fare source sent invalid JSON');
    }
  }
}
