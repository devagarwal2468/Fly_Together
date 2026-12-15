import { INDIA_AIRPORTS } from './india-airports';

export interface City {
  /** IATA airport/city code. */
  code: string;
  name: string;
  state: string;
  aliases: readonly string[];
}

/**
 * Indian airports with scheduled departures (DGCA schedule), generated from OurAirports by
 * scripts/data/import-flight-data.ts. Codes are IATA location identifiers.
 */
export const CITIES: readonly City[] = INDIA_AIRPORTS;

const normalise = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

const INDEX: ReadonlyMap<string, City> = (() => {
  const m = new Map<string, City>();
  // Codes, names and aliases first; first entry wins, so the list order settles any overlap.
  for (const c of CITIES) {
    for (const key of [c.code, c.name, ...c.aliases]) {
      if (!m.has(normalise(key))) m.set(normalise(key), c);
    }
  }
  // Then names without their parenthetical ("Goa (Mopa)" → "goa"), only where nothing else claims it.
  for (const c of CITIES) {
    const plain = normalise(c.name.replace(/\s*\(.*\)/, ''));
    if (!m.has(plain)) m.set(plain, c);
  }
  return m;
})();

export function resolveCity(input: string): City | undefined {
  return INDEX.get(normalise(input));
}

export function isKnownCityCode(code: string): boolean {
  return CITIES.some((c) => c.code === code);
}
