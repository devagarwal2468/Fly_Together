import { resolveCity } from '@ft/domain';
import type { PlaceDto } from '@ft/contracts';
import { filterCities } from './cities';

/**
 * A From/To choice: one airport ("HYD") or every airport of a city ("GOI,GOX"). `codes` is what
 * goes in the URL; the rest is only for display.
 */
export interface Place {
  codes: string;
  label: string;
  detail: string;
  badge: string;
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
    };
  }
  const a = p.airport;
  return {
    codes: a.code,
    label: a.city,
    detail: `${a.name}${a.country === 'IN' ? '' : `, ${a.countryName}`}`,
    badge: a.code,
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
