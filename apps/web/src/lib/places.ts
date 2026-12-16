import { resolveCity } from '@ft/domain';
import type { PlaceDto } from '@ft/contracts';
import { filterCities } from './cities';

/**
 * A From/To choice: one airport ("HYD"), every airport of a city ("GOI,GOX"), a whole state or
 * country ("IN-BR", "TH") or anywhere. `codes` is what goes in the URL; the rest is for display.
 * Areas and anywhere are destinations only: they open the explore page, not a flight search.
 */
export interface Place {
  codes: string;
  label: string;
  detail: string;
  badge: string;
  kind?: 'airport' | 'city' | 'area' | 'anywhere';
}

export const ANYWHERE: Place = {
  codes: 'anywhere',
  label: 'Anywhere',
  detail: 'See every place you can fly to',
  badge: '',
  kind: 'anywhere',
};

/** True for a whole state, a whole country or anywhere: these open the explore page. */
export const isArea = (p: Place | null | undefined): boolean =>
  p?.kind === 'area' || p?.kind === 'anywhere';

/** "anywhere", a country ("TH") or a state ("IN-BR") from a URL value, or null. */
export function parseArea(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (s.toLowerCase() === 'anywhere') return 'anywhere';
  return /^[A-Za-z]{2}(-[A-Za-z0-9]{1,3})?$/.test(s) ? s.toUpperCase() : null;
}

const shortName = (name: string) => name.replace(/\s*\(.*\)/, '');

export function placeFromDto(p: PlaceDto): Place {
  if (p.kind === 'metro') {
    const codes = p.airports.map((a) => a.code);
    return {
      codes: codes.join(','),
      label: p.name,
      detail: `All airports · ${codes.join(', ')}`,
      badge: 'ALL',
      kind: 'city',
    };
  }
  if (p.kind === 'region' || p.kind === 'country') {
    const n = p.airportCount;
    const where = p.kind === 'region' && p.country !== 'IN' ? `, ${p.countryName}` : '';
    return {
      codes: p.code,
      label: p.name,
      detail: `${p.kind === 'region' ? 'State' : 'Country'}${where} · ${n} ${n === 1 ? 'airport' : 'airports'}`,
      badge: p.kind === 'region' ? 'STATE' : 'COUNTRY',
      kind: 'area',
    };
  }
  const a = p.airport;
  return {
    codes: a.code,
    label: a.city,
    detail: `${a.name}${a.country === 'IN' ? '' : `, ${a.countryName}`}`,
    badge: a.code,
    kind: 'airport',
  };
}

/** Indian airports from the bundled list: used for the empty field and when the API is down. */
export function localPlaces(query: string, limit = 8): Place[] {
  return filterCities(query, limit).map(({ city }) => ({
    codes: city.code,
    label: shortName(city.name),
    detail: `${city.name.includes('(') ? `${city.name}, ` : ''}${city.state}`,
    badge: city.code,
  }));
}

const GOA: Place = {
  codes: 'GOI,GOX',
  label: 'Goa',
  detail: 'All airports · GOI, GOX',
  badge: 'ALL',
  kind: 'city',
};

/** Shown before the traveller types: the busiest Indian airports. Ordering only. */
export const POPULAR_PLACES: Place[] = [
  ...localPlaces('', 4),
  GOA,
  ...['MAA', 'CCU', 'PAT'].flatMap((c) => localPlaces(c, 1)),
];

/** Normalises a URL value to a comma list of IATA codes, or null. Accepts old links ("patna"). */
export function parseCodes(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^[A-Z]{3}(,[A-Z]{3}){0,5}$/.test(s)) return [...new Set(s.split(','))].join(',');
  return resolveCity(s)?.code ?? null;
}

/** Display label for codes when nothing better is known: Indian names from the bundled list. */
export function placeLabel(codes: string): string {
  const list = codes.split(',');
  if (list.length > 1) {
    const names = new Set(list.map((c) => shortName(resolveCity(c)?.name ?? c)));
    return names.size === 1 ? [...names][0]! : list.join(', ');
  }
  const city = resolveCity(list[0]!);
  return city ? shortName(city.name) : list[0]!;
}

export function localPlace(codes: string): Place {
  const list = codes.split(',');
  return {
    codes,
    label: placeLabel(codes),
    detail: list.length > 1 ? `All airports · ${list.join(', ')}` : '',
    badge: list.length > 1 ? 'ALL' : list[0]!,
  };
}
