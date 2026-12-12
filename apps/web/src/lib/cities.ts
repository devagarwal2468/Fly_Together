import { CITIES, type City } from '@ft/domain';

/** Busiest hubs first so an empty combobox shows the likely choices. Ordering only, no data claims. */
const POPULAR = ['DEL', 'BOM', 'BLR', 'HYD', 'MAA', 'CCU', 'PAT', 'LKO', 'GAU', 'PNQ'];

export interface CityMatch {
  city: City;
  /** The alias that matched when the city's name and code did not, e.g. "bangalore". */
  matchedAlias: string | null;
  score: number;
}

const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function scoreCity(city: City, q: string): { score: number; alias: string | null } | null {
  const code = city.code.toLowerCase();
  const name = norm(city.name);
  if (code === q) return { score: 100, alias: null };
  if (name === q) return { score: 95, alias: null };
  if (name.startsWith(q)) return { score: 80, alias: null };
  if (code.startsWith(q)) return { score: 75, alias: null };
  for (const a of city.aliases) {
    const alias = norm(a);
    if (alias === q) return { score: 70, alias: a };
    if (alias.startsWith(q)) return { score: 60, alias: a };
  }
  if (name.split(/[\s()]+/).some((w) => w.startsWith(q))) return { score: 50, alias: null };
  if (name.includes(q)) return { score: 30, alias: null };
  const alias = city.aliases.find((a) => norm(a).includes(q));
  if (alias) return { score: 20, alias };
  if (norm(city.state).startsWith(q)) return { score: 10, alias: null };
  return null;
}

const popularity = (code: string) => {
  const i = POPULAR.indexOf(code);
  return i === -1 ? POPULAR.length : i;
};

/** Filters the supported cities for the From/To combobox: code, name, alias, then state. */
export function filterCities(query: string, limit = Infinity): CityMatch[] {
  const q = norm(query);
  const results: CityMatch[] = [];
  for (const city of CITIES) {
    if (!q) {
      results.push({ city, matchedAlias: null, score: 0 });
      continue;
    }
    const s = scoreCity(city, q);
    if (s) results.push({ city, matchedAlias: s.alias, score: s.score });
  }
  results.sort(
    (a, b) =>
      b.score - a.score ||
      popularity(a.city.code) - popularity(b.city.code) ||
      a.city.name.localeCompare(b.city.name),
  );
  return results.slice(0, limit);
}

export function cityName(code: string): string {
  return CITIES.find((c) => c.code === code)?.name ?? code;
}

/** Short display name without the airport qualifier: "Goa (Dabolim)" -> "Goa". */
export function cityShortName(code: string): string {
  return cityName(code).replace(/\s*\(.*\)/, '');
}
