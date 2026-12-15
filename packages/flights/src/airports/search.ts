import { METROS } from './india.js';
import type { Airport } from './types.js';

/**
 * Type-ahead search over the airport catalogue.
 *
 * Every searchable word (IATA code, city, airport name words, aliases, country) goes into one array
 * sorted by text. A prefix query is two binary searches for the range of keys starting with it:
 * O(log n + matches), with the whole index in one flat array (about 30,000 keys for 4,150
 * airports), which uses far less memory than a character trie and is as fast at this size.
 */

export interface AirportMatch {
  kind: 'airport';
  airport: Airport;
  score: number;
}

export interface MetroMatch {
  kind: 'metro';
  /** Metro key, e.g. "GOA". Searching it covers all `codes`. */
  key: string;
  name: string;
  country: string;
  codes: readonly string[];
  score: number;
}

export type PlaceMatch = AirportMatch | MetroMatch;

type Field = 'code' | 'city' | 'alias' | 'name' | 'country';
const FIELD_WEIGHT: Record<Field, number> = {
  code: 60,
  city: 50,
  alias: 40,
  name: 25,
  country: 10,
};

interface Key {
  text: string;
  airport: number;
  field: Field;
  /** Position of the word in its field (first word of "New Delhi" ranks above second). */
  word: number;
}

/** Lower case, accents removed, punctuation to spaces. "Kraków" → "krakow". */
export function normalise(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export class AirportIndex {
  private readonly keys: Key[];
  private readonly byCode = new Map<string, Airport>();

  constructor(readonly airports: readonly Airport[]) {
    const keys: Key[] = [];
    airports.forEach((a, i) => {
      this.byCode.set(a.code, a);
      const add = (field: Field, text: string): void => {
        const n = normalise(text);
        if (!n) return;
        keys.push({ text: n, airport: i, field, word: 0 });
        n.split(' ').forEach((w, j) => {
          if (j > 0 && w.length > 1) keys.push({ text: w, airport: i, field, word: j });
        });
      };
      add('code', a.code);
      add('city', a.city);
      add('name', a.name);
      add('country', a.countryName);
      for (const alias of a.aliases) add('alias', alias);
    });
    keys.sort((x, y) => (x.text < y.text ? -1 : x.text > y.text ? 1 : 0));
    this.keys = keys;
  }

  get(code: string): Airport | undefined {
    return this.byCode.get(code.toUpperCase());
  }

  private lowerBound(prefix: string): number {
    let lo = 0;
    let hi = this.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if ((this.keys[mid] as Key).text < prefix) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Best matches for what a traveller typed. Cities with several airports come first as one entry. */
  search(query: string, limit = 8): PlaceMatch[] {
    const q = normalise(query);
    if (!q) return [];
    const best = new Map<number, number>();
    for (let i = this.lowerBound(q); i < this.keys.length; i += 1) {
      const k = this.keys[i] as Key;
      if (!k.text.startsWith(q)) break;
      const a = this.airports[k.airport] as Airport;
      let s = FIELD_WEIGHT[k.field] - k.word * 5;
      if (k.text === q) s += 30; // whole word, not just a prefix
      // "hyd" means HYD; "goa" means the city Goa more than Genova's code GOA, so a whole-name
      // city match gets the same bonus and the busier airport wins on popularity.
      if (k.text === q && (k.field === 'code' || (k.field === 'city' && k.word === 0))) s += 100;
      s += this.popularity(a);
      if (s > (best.get(k.airport) ?? -Infinity)) best.set(k.airport, s);
    }
    const airports: AirportMatch[] = [...best]
      .map(([i, score]) => ({
        kind: 'airport' as const,
        airport: this.airports[i] as Airport,
        score,
      }))
      .sort((a, b) => b.score - a.score || a.airport.code.localeCompare(b.airport.code));

    const metros: MetroMatch[] = [];
    for (const [key, m] of Object.entries(METROS)) {
      const hits = airports.filter((x) => x.airport.metro === key);
      if (hits.length < 2) continue;
      metros.push({
        kind: 'metro',
        key,
        name: m.name,
        country: hits[0]?.airport.country ?? '',
        codes: m.codes,
        score: Math.max(...hits.map((h) => h.score)) + 1,
      });
    }
    return [...metros, ...airports].sort((a, b) => b.score - a.score).slice(0, limit);
  }

  /** Busy Indian airports first, then large international ones. */
  private popularity(a: Airport): number {
    const size = a.size === 'large' ? 12 : a.size === 'medium' ? 6 : 0;
    const traffic =
      a.weeklyDepartures > 0 ? Math.min(20, Math.log2(1 + a.weeklyDepartures) * 2) : 0;
    return size + traffic + (a.country === 'IN' ? 10 : 0);
  }
}
