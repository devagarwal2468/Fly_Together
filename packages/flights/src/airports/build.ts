import { addDays, runsOn } from '../schedule/time.js';
import type { ScheduledLeg } from '../schedule/types.js';
import { IATA_SUPPLEMENT, INDIA_CITY, METROS, WORLD_CITY } from './india.js';
import type { Airport, AirportSize } from './types.js';

const SIZE: Readonly<Record<string, AirportSize>> = {
  large_airport: 'large',
  medium_airport: 'medium',
  small_airport: 'small',
};

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * Region names as travellers say them. OurAirports keeps placeholders such as "(unassigned)" and a
 * few formal or old names; those placeholders are dropped (empty string).
 */
export function cleanRegionName(raw: string): string {
  const n = clean(raw)
    .replace(' (National Capital Territory)', '')
    .replace(/^Pondicherry$/, 'Puducherry');
  return /^\(.*\)$/.test(n) ? '' : n;
}

/**
 * Builds the airport catalogue from OurAirports' airports.csv and countries.csv records.
 *
 * Kept: airports with an IATA code that OurAirports marks as having scheduled service, plus any
 * airport the bundled schedule flies to (OurAirports' volunteer-kept flag lags new routes: Shimla,
 * Pithoragarh and a dozen other DGCA stations are marked "no").
 */
export function buildCatalogue(
  airports: readonly Record<string, string>[],
  countries: readonly Record<string, string>[],
  legs: readonly ScheduledLeg[] = [],
  /** Monday of the week used to count weekly departures (ISO date). */
  referenceWeek?: string,
  /** OurAirports regions.csv records, for state names ("IN-BR" → "Bihar"). */
  regions: readonly Record<string, string>[] = [],
): { airports: Airport[]; missingScheduleCodes: string[] } {
  const countryName = new Map(countries.map((c) => [c.code ?? '', c.name ?? '']));
  const regionName = new Map(regions.map((r) => [r.code ?? '', cleanRegionName(r.name ?? '')]));
  const weekly = new Map<string, number>();
  const served = new Set<string>();
  for (const l of legs) {
    served.add(l.origin);
    served.add(l.destination);
  }
  if (referenceWeek) {
    for (let i = 0; i < 7; i += 1) {
      const day = addDays(referenceWeek, i);
      const flown = new Set<string>();
      for (const l of legs) {
        const key = `${l.airline}${l.number}|${l.origin}`;
        if (!runsOn(l, day) || flown.has(key)) continue;
        flown.add(key);
        weekly.set(l.origin, (weekly.get(l.origin) ?? 0) + 1);
      }
    }
  }
  const metroOf = new Map<string, string>();
  for (const [key, m] of Object.entries(METROS)) for (const c of m.codes) metroOf.set(c, key);
  // Note: an airport can be in one metro only; the table above has no code twice (tested).

  const byCode = new Map<string, Airport>();
  const score = new Map<string, number>();
  for (const a of airports) {
    const code = (clean(a.iata_code ?? '') || IATA_SUPPLEMENT[a.ident ?? ''] || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    if (a.scheduled_service !== 'yes' && !served.has(code)) continue;
    const lat = Number(a.latitude_deg);
    const lon = Number(a.longitude_deg);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const country = clean(a.iso_country ?? '').toUpperCase();
    const fix: { city: string; aliases?: string[]; region?: string } | undefined =
      country === 'IN' ? INDIA_CITY[code] : WORLD_CITY[code];
    const municipality = clean(a.municipality ?? '').replace(/\s*\(.*\)$/, '');
    const name = clean(a.name ?? '');
    const airport: Airport = {
      code,
      name,
      city: fix?.city ?? (municipality || name),
      country,
      countryName: countryName.get(country) ?? country,
      lat: Math.round(lat * 1e4) / 1e4,
      lon: Math.round(lon * 1e4) / 1e4,
      size: SIZE[a.type ?? ''] ?? 'other',
      aliases: [
        ...new Set(
          [...(fix?.aliases ?? []), municipality.toLowerCase()].filter(
            (s) => s && s !== (fix?.city ?? municipality).toLowerCase(),
          ),
        ),
      ],
      weeklyDepartures: weekly.get(code) ?? 0,
    };
    const metro = metroOf.get(code);
    if (metro) airport.metro = metro;
    const region = fix?.region ?? clean(a.iso_region ?? '').toUpperCase();
    const rName = regionName.get(region);
    if (region && rName) {
      airport.region = region;
      airport.regionName = rName;
    }
    // OurAirports occasionally lists a code twice (a closed field kept beside the new one): keep
    // the record with scheduled service, then the larger airport.
    const rank =
      (a.scheduled_service === 'yes' ? 10 : 0) +
      ['other', 'small', 'medium', 'large'].indexOf(airport.size);
    if (rank > (score.get(code) ?? -1)) {
      byCode.set(code, airport);
      score.set(code, rank);
    }
  }
  const missingScheduleCodes = [...served].filter((c) => !byCode.has(c)).sort();
  return {
    airports: [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code)),
    missingScheduleCodes,
  };
}
