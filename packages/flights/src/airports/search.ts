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

/** A whole state or region ("Bihar", "California"): every catalogue airport in it. */
export interface RegionMatch {
  kind: 'region';
  /** ISO 3166-2 code, e.g. "IN-BR". */
  code: string;
  name: string;
  country: string;
  countryName: string;
  codes: readonly string[];
  score: number;
}

/** A whole country ("Thailand"): every catalogue airport in it. */
export interface CountryMatch {
  kind: 'country';
  /** ISO 3166-1 alpha-2. */
  code: string;
  name: string;
  codes: readonly string[];
  score: number;
}

export type PlaceMatch = AirportMatch | MetroMatch | RegionMatch | CountryMatch;

/** What people type for some countries besides the official name. Lower case. */
export const COUNTRY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  US: ['usa', 'us', 'america', 'united states of america'],
  GB: ['uk', 'england', 'britain', 'great britain', 'scotland'],
  AE: ['uae', 'emirates'],
  KR: ['south korea', 'korea'],
  RU: ['russia'],
  NL: ['holland'],
  CZ: ['czech republic'],
  TR: ['turkey', 'turkiye'],
};

/** Old or common spellings of Indian states. Lower case. */
export const REGION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'IN-OR': ['orissa'],
  'IN-UT': ['uttaranchal'],
  'IN-CT': ['chattisgarh'],
  'IN-JK': ['kashmir'],
  'IN-AN': ['andaman'],
  'IN-DH': ['daman and diu'],
};

interface Area {
  kind: 'region' | 'country';
  code: string;
  name: string;
  country: string;
  countryName: string;
  /** Normalised names: the official one first, then aliases. */
  names: string[];
  codes: string[];
  popularity: number;
}

type Field = 'code' | 'city' | 'alias' | 'name' | 'region' | 'country';
const FIELD_WEIGHT: Record<Field, number> = {
  code: 60,
  city: 50,
  alias: 40,
  name: 25,
  region: 15,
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
  /** States and countries offered as suggestions ("anywhere in …"). */
  private readonly areas: Area[];
  /** Every state and country with an airport, by code (explore accepts any of them). */
  private readonly areaByCode = new Map<string, Area>();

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
      if (a.regionName) add('region', a.regionName);
      for (const alias of a.aliases) add('alias', alias);
    });
    keys.sort((x, y) => (x.text < y.text ? -1 : x.text > y.text ? 1 : 0));
    this.keys = keys;
    this.areas = this.buildAreas();
  }

  /** Airports of a state ("IN-BR") or country ("TH"), busiest first. */
  airportsIn(area: string): Airport[] {
    const a = this.areaByCode.get(area.toUpperCase());
    return a ? a.codes.map((c) => this.byCode.get(c) as Airport) : [];
  }

  /** The state or country for a code, if it has airports. */
  area(code: string):
    | {
        kind: 'region' | 'country';
        code: string;
        name: string;
        country: string;
        countryName: string;
      }
    | undefined {
    const a = this.areaByCode.get(code.toUpperCase());
    return (
      a && {
        kind: a.kind,
        code: a.code,
        name: a.name,
        country: a.country,
        countryName: a.countryName,
      }
    );
  }

  private buildAreas(): Area[] {
    const groups = new Map<string, Area>();
    const busiest = [...this.airports].sort(
      (x, y) => this.popularity(y) - this.popularity(x) || x.code.localeCompare(y.code),
    );
    const put = (
      kind: Area['kind'],
      code: string,
      name: string,
      a: Airport,
      extra: readonly string[],
    ) => {
      let g = groups.get(code);
      if (!g) {
        g = {
          kind,
          code,
          name,
          country: a.country,
          countryName: a.countryName,
          names: [...new Set([name, ...extra].map(normalise).filter(Boolean))],
          codes: [],
          popularity: 0,
        };
        groups.set(code, g);
      }
      g.codes.push(a.code);
      g.popularity = Math.max(g.popularity, this.popularity(a));
    };
    for (const a of busiest) {
      put('country', a.country, a.countryName, a, COUNTRY_ALIASES[a.country] ?? []);
      if (a.region && a.regionName)
        put('region', a.region, a.regionName, a, REGION_ALIASES[a.region] ?? []);
    }
    for (const g of groups.values()) this.areaByCode.set(g.code, g);
    // A state whose airports are all in the city or metro of the same name ("Delhi", "Goa") adds
    // nothing over the city entry, so it is left out.
    return [...groups.values()].filter((g) => {
      if (g.kind === 'country') return true;
      const n = normalise(g.name);
      return !g.codes.every((c) => {
        const a = this.byCode.get(c) as Airport;
        return normalise(a.city) === n || (a.metro && normalise(METROS[a.metro]?.name ?? '') === n);
      });
    });
  }

  /** States and countries whose name (or a word of it) starts with the query. */
  private areaMatches(q: string): PlaceMatch[] {
    const out: PlaceMatch[] = [];
    for (const g of this.areas) {
      let s = -Infinity;
      for (const n of g.names) {
        if (n === q) s = Math.max(s, 300);
        else if (q.length >= 3 && n.startsWith(q)) s = Math.max(s, 110);
        else if (q.length >= 3 && n.split(' ').some((w) => w.startsWith(q))) s = Math.max(s, 40);
      }
      if (s === -Infinity) continue;
      // An area of one airport is just that airport: typing "Ladakh" or "Bali" in full puts it
      // first. A busy area outranks a quiet one.
      if (g.codes.length < 2) {
        const only = this.byCode.get(g.codes[0] as string) as Airport;
        if (s >= 300) out.push({ kind: 'airport', airport: only, score: s + g.popularity });
        continue;
      }
      const score = s + g.popularity;
      out.push(
        g.kind === 'region'
          ? {
              kind: 'region',
              code: g.code,
              name: g.name,
              country: g.country,
              countryName: g.countryName,
              codes: g.codes,
              score,
            }
          : { kind: 'country', code: g.code, name: g.name, codes: g.codes, score },
      );
    }
    return out;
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
    // "New York" and "Singapore" are cities first: a state or country of the same name goes
    // just below the best city entry instead of above it.
    const cityTop = Math.max(
      -Infinity,
      ...[...metros, ...airports]
        .filter((m) =>
          m.kind === 'metro' ? normalise(m.name) === q : normalise(m.airport.city) === q,
        )
        .map((m) => m.score),
    );
    const areas = this.areaMatches(q).map((a) =>
      cityTop > -Infinity ? { ...a, score: Math.min(a.score, cityTop - 0.5) } : a,
    );
    const seen = new Set<string>();
    return [...areas, ...metros, ...airports]
      .sort((a, b) => b.score - a.score)
      .filter((m) => {
        const id =
          m.kind === 'airport'
            ? m.airport.code
            : `${m.kind}:${m.kind === 'metro' ? m.key : m.code}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, limit);
  }

  /** Busy Indian airports first, then large international ones. */
  popularity(a: Airport): number {
    const size = a.size === 'large' ? 12 : a.size === 'medium' ? 6 : 0;
    const traffic =
      a.weeklyDepartures > 0 ? Math.min(20, Math.log2(1 + a.weeklyDepartures) * 2) : 0;
    return size + traffic + (a.country === 'IN' ? 10 : 0);
  }
}
