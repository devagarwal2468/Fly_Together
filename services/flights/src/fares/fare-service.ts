import type { FareDealDto, FareResponse } from '@ft/contracts';
import type { Logger } from '@ft/platform';
import type { FareStore } from './file-store';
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
  /** Keeps the cache and today's count across restarts, so no search is spent twice. */
  store?: FareStore;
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
    const saved = o.store?.load();
    if (saved) {
      const now = this.now().getTime();
      for (const [key, at, quote] of saved.entries) {
        if (now - at < o.cacheMinutes * 60_000) this.remember(key, { at, quote });
      }
      if (saved.day === this.istDay()) {
        this.day = saved.day;
        this.usedToday = saved.usedToday;
      }
    }
  }

  private istDay(): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(this.now());
  }

  /** Writes the snapshot; a failed write is logged and never breaks a fare answer. */
  private persist(): void {
    if (!this.o.store) return;
    try {
      this.o.store.save({
        day: this.day,
        usedToday: this.usedToday,
        entries: [...this.cache].map(([k, e]) => [k, e.at, e.quote]),
      });
    } catch (err) {
      this.o.logger.warn({ err: (err as Error).message }, 'fare cache not saved');
    }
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
      const quote = await source.quote(from, to, date).finally(() => this.persist());
      const entry = { at: this.now().getTime(), quote };
      this.remember(key, entry);
      this.persist();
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

  /** A price already fetched for exactly this route and date, if still fresh. Never searches. */
  peek(
    from: readonly string[],
    to: readonly string[],
    date: string,
  ): { lowest: number; level: string | null; retrievedAt: string } | null {
    const e = this.cache.get(`${from.join(',')}|${to.join(',')}|${date}`);
    if (!e || this.now().getTime() - e.at >= this.o.cacheMinutes * 60_000) return null;
    const prices = e.quote.offers.map((o) => o.price).filter((p): p is number => p !== null);
    const lowest = e.quote.insights?.lowest ?? (prices.length ? Math.min(...prices) : null);
    if (lowest === null) return null;
    return {
      lowest,
      level: e.quote.insights?.level ?? null,
      retrievedAt: new Date(e.at).toISOString(),
    };
  }

  /**
   * Prices already fetched in the cache window, for future dates, with a price: the cheapest
   * relative to the route's usual range first. Never triggers a fare search.
   */
  recent(limit = 24): FareDealDto[] {
    const now = this.now().getTime();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(this.now());
    const out: FareDealDto[] = [];
    for (const [key, e] of this.cache) {
      if (now - e.at >= this.o.cacheMinutes * 60_000) continue;
      const [from, to, date] = key.split('|') as [string, string, string];
      if (date < today) continue;
      const i = e.quote.insights;
      const prices = e.quote.offers.map((o) => o.price).filter((p): p is number => p !== null);
      const lowest = i?.lowest ?? (prices.length ? Math.min(...prices) : null);
      if (lowest === null) continue;
      out.push({
        from: from.split(','),
        to: to.split(','),
        date,
        lowest,
        level: i?.level ?? null,
        typicalLow: i?.typicalLow ?? null,
        typicalHigh: i?.typicalHigh ?? null,
        belowTypicalBy: i?.typicalLow ? Math.max(0, i.typicalLow - lowest) : 0,
        retrievedAt: new Date(e.at).toISOString(),
      });
    }
    const rank = (d: FareDealDto) => (d.level === 'low' ? 0 : d.level === 'typical' ? 1 : 2);
    return out
      .sort(
        (a, b) => rank(a) - rank(b) || b.belowTypicalBy - a.belowTypicalBy || a.lowest - b.lowest,
      )
      .slice(0, limit);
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
