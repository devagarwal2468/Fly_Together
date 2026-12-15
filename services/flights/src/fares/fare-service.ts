import type { FareResponse } from '@ft/contracts';
import type { Logger } from '@ft/platform';
import type { FareQuote, FareSource } from './serpapi';

export const FARE_SOURCE = {
  name: 'Google Flights via SerpApi',
  url: 'https://www.google.com/travel/flights',
} as const;

export interface FareServiceOptions {
  source: FareSource | null;
  logger: Logger;
  /** How long a route+date answer is reused, minutes. */
  cacheMinutes: number;
  /** Most fare-source searches per day (IST) from this process. */
  dailyLimit: number;
  /** Searches always left untouched on the account, so the quota never runs dry. */
  reserve: number;
  now?: () => Date;
  maxEntries?: number;
}

interface Entry {
  at: number;
  quote: FareQuote;
}

/**
 * Live fares with three guards around a small free quota: answers are cached per route and date,
 * concurrent identical searches share one request, and searches stop at a daily limit or when the
 * account's remaining searches reach the reserve. Failures never break flight search.
 */
export class FareService {
  private readonly cache = new Map<string, Entry>();
  private readonly inflight = new Map<string, Promise<FareResponse>>();
  private day = '';
  private usedToday = 0;
  private left: { at: number; value: number | null } | null = null;
  private readonly now: () => Date;

  constructor(private readonly o: FareServiceOptions) {
    this.now = o.now ?? (() => new Date());
  }

  get connected(): boolean {
    return this.o.source !== null;
  }

  async fares(from: string[], to: string[], date: string): Promise<FareResponse> {
    if (!this.o.source) return this.empty('not-connected');
    const key = `${from.join(',')}|${to.join(',')}|${date}`;
    const hit = this.cache.get(key);
    if (hit && this.now().getTime() - hit.at < this.o.cacheMinutes * 60_000) {
      return this.answer(hit);
    }
    const running = this.inflight.get(key);
    if (running) return running;
    const p = this.fetch(key, from, to, date).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private async fetch(
    key: string,
    from: string[],
    to: string[],
    date: string,
  ): Promise<FareResponse> {
    const source = this.o.source!;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(this.now());
    if (today !== this.day) {
      this.day = today;
      this.usedToday = 0;
    }
    if (this.usedToday >= this.o.dailyLimit) return this.empty('limit-reached');
    try {
      const left = await this.searchesLeft(source);
      if (left !== null && left <= this.o.reserve) return this.empty('limit-reached');
      this.usedToday += 1;
      if (this.left?.value != null) this.left.value -= 1;
      const quote = await source.quote(from, to, date);
      const entry = { at: this.now().getTime(), quote };
      this.remember(key, entry);
      this.o.logger.info(
        { route: key, offers: quote.offers.length, usedToday: this.usedToday },
        'fares fetched',
      );
      return this.answer(entry);
    } catch (err) {
      this.o.logger.warn({ route: key, err: (err as Error).message }, 'fare source failed');
      return this.empty('unavailable');
    }
  }

  /** The account check is free; it is re-read every 10 minutes. */
  private async searchesLeft(source: FareSource): Promise<number | null> {
    const t = this.now().getTime();
    if (!this.left || t - this.left.at > 10 * 60_000) {
      this.left = { at: t, value: await source.searchesLeft() };
    }
    return this.left.value;
  }

  private remember(key: string, entry: Entry) {
    this.cache.delete(key);
    this.cache.set(key, entry);
    const max = this.o.maxEntries ?? 500;
    while (this.cache.size > max) this.cache.delete(this.cache.keys().next().value!);
  }

  private answer(e: Entry): FareResponse {
    return {
      status: 'ok',
      source: { ...FARE_SOURCE },
      currency: 'INR',
      retrievedAt: new Date(e.at).toISOString(),
      insights: e.quote.insights,
      offers: e.quote.offers,
    };
  }

  private empty(status: Exclude<FareResponse['status'], 'ok'>): FareResponse {
    return {
      status,
      source: { ...FARE_SOURCE },
      currency: 'INR',
      retrievedAt: null,
      insights: null,
      offers: [],
    };
  }
}
