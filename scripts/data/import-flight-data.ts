/**
 * Rebuilds packages/flights/data/{airports,schedule}.json and IMPORT_REPORT.md from downloaded files.
 *
 *   npx tsx scripts/data/import-flight-data.ts \
 *     --ourairports <dir with airports.csv and countries.csv> \
 *     --dgca <dir with the DGCA domestic schedule PDFs> \
 *     --retrieved 2026-12-15
 *
 * Sources (download them yourself; nothing here goes to the network):
 *   OurAirports  https://ourairports.com/data/  (public domain)
 *   DGCA         https://www.dgca.gov.in/digigov-portal/ → "Domestic Flight Schedule"
 * Needs `pdftotext` (poppler-utils).
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { buildCatalogue } from '../../packages/flights/src/airports/build.js';
import { parseCsvRecords } from '../../packages/flights/src/airports/csv.js';
import {
  AIRLINE_NAMES,
  DGCA_STATION_OVERRIDES,
  DISAMBIGUATION,
  IATA_SUPPLEMENT,
  METROS,
} from '../../packages/flights/src/airports/india.js';
import type { AirportCatalogue } from '../../packages/flights/src/airports/types.js';
import { encodeSchedule } from '../../packages/flights/src/schedule/codec.js';
import {
  buildLegs,
  plausibleMinBlock,
  resolveStationCodes,
} from '../../packages/flights/src/schedule/dgca-build.js';
import { distanceKm } from '../../packages/flights/src/geo.js';
import {
  parseDgcaWords,
  wordsFromBbox,
  type DgcaRow,
} from '../../packages/flights/src/schedule/dgca-parse.js';
import { addDays, isoWeekday } from '../../packages/flights/src/schedule/time.js';
import type { Schedule } from '../../packages/flights/src/schedule/types.js';

const { values } = parseArgs({
  options: {
    ourairports: { type: 'string' },
    dgca: { type: 'string' },
    retrieved: { type: 'string' },
  },
});
if (!values.ourairports || !values.dgca || !/^\d{4}-\d{2}-\d{2}$/.test(values.retrieved ?? '')) {
  console.error('Usage: --ourairports <dir> --dgca <dir> --retrieved YYYY-MM-DD');
  process.exit(2);
}
const retrieved = values.retrieved as string;
const out = new URL('../../packages/flights/data/', import.meta.url);

// 1. DGCA rows
const rows: DgcaRow[] = [];
const files: { file: string; operator: string; rows: number; issues: number }[] = [];
let published = '';
let season = '';
for (const file of readdirSync(values.dgca)
  .filter((f) => f.toLowerCase().endsWith('.pdf'))
  .sort()) {
  const html = execFileSync('pdftotext', ['-bbox', join(values.dgca, file), '-'], {
    maxBuffer: 1 << 28,
  }).toString('utf8');
  const r = parseDgcaWords(wordsFromBbox(html));
  rows.push(...r.rows);
  files.push({ file, operator: r.operator ?? '?', rows: r.rows.length, issues: r.issues.length });
  if (r.issues.length) console.warn(file, r.issues.slice(0, 5));
  published = r.publishedDate ?? published;
  season = r.season ?? season;
}

// 2. Stations and legs
const csv = (name: string): Record<string, string>[] =>
  parseCsvRecords(readFileSync(join(values.ourairports as string, name), 'utf8'));
const stations = resolveStationCodes(rows, DGCA_STATION_OVERRIDES);
if (stations.unresolved.length) {
  console.error('Unresolved DGCA stations (add to DGCA_STATION_OVERRIDES):', stations.unresolved);
  process.exit(1);
}
// Coordinates of Indian airports straight from OurAirports, so a flight that would be faster than
// physically possible (an arrival row from another rotation of the flight number) is not built.
const where = new Map<string, { lat: number; lon: number }>();
for (const a of csv('airports.csv')) {
  if (a.iso_country !== 'IN') continue;
  const code = (a.iata_code || IATA_SUPPLEMENT[a.ident ?? ''] || '').toUpperCase();
  if (code) where.set(code, { lat: Number(a.latitude_deg), lon: Number(a.longitude_deg) });
}
const built = buildLegs(rows, stations.codes, {
  minBlockMin: (o, d) => {
    const a = where.get(o);
    const b = where.get(d);
    return a && b ? plausibleMinBlock(distanceKm(a, b)) : 0;
  },
});
const unknownAirlines = [...new Set(built.legs.map((l) => l.airline))].filter(
  (a) => !AIRLINE_NAMES[a],
);
if (unknownAirlines.length) {
  console.error('Airline designators without a name in AIRLINE_NAMES:', unknownAirlines);
  process.exit(1);
}
const coversFrom = built.legs.reduce((m, l) => (l.validFrom < m ? l.validFrom : m), '9999-12-31');
const coversTo = built.legs.reduce((m, l) => (l.validTo > m ? l.validTo : m), '0000-01-01');
const schedule: Schedule = {
  source: {
    name: 'DGCA approved domestic schedule',
    season: `${season} ${coversFrom.slice(0, 4)}`,
    publishedDate: published,
    retrievedDate: retrieved,
    url: 'https://www.dgca.gov.in/digigov-portal/',
    coversFrom,
    coversTo,
    note: 'Approved schedule filed by Indian airlines with DGCA. Actual operations can differ (cancellations, retimings); check with the airline.',
  },
  airlines: Object.fromEntries(
    [...new Set(built.legs.map((l) => l.airline))].sort().map((a) => [a, AIRLINE_NAMES[a] ?? a]),
  ),
  legs: built.legs,
};

// 3. Airports (reference week: the Monday nearest the middle of the season)
const mid = addDays(
  coversFrom,
  Math.floor((Date.parse(coversTo) - Date.parse(coversFrom)) / 172_800_000),
);
const referenceWeek = addDays(mid, 1 - isoWeekday(mid));
const cat = buildCatalogue(
  csv('airports.csv'),
  csv('countries.csv'),
  built.legs,
  referenceWeek,
  csv('regions.csv'),
);
if (cat.missingScheduleCodes.length) {
  console.error('Schedule airports missing from OurAirports:', cat.missingScheduleCodes);
  process.exit(1);
}
const india = cat.airports.filter((a) => a.country === 'IN');
const catalogue: AirportCatalogue = {
  source: {
    name: 'OurAirports',
    url: 'https://ourairports.com/data/',
    licence: 'Public domain',
    retrievedDate: retrieved,
  },
  airports: cat.airports,
};

/**
 * One record per line: small enough to load fast, and a re-import shows as a readable diff of the
 * legs and airports that changed. (Prettier skips these files; see .prettierignore.)
 */
function linesJson(head: Record<string, unknown>, key: string, items: readonly unknown[]): string {
  const top = JSON.stringify(head).slice(0, -1);
  const body = items.map((i) => JSON.stringify(i)).join(',\n');
  return `${top},${JSON.stringify(key)}:[\n${body}\n]}\n`;
}
const { legs: legTuples, ...scheduleHead } = encodeSchedule(schedule);
writeFileSync(new URL('schedule.json', out), linesJson(scheduleHead, 'legs', legTuples));
const { airports: airportList, ...catalogueHead } = catalogue;
writeFileSync(new URL('airports.json', out), linesJson(catalogueHead, 'airports', airportList));

// 4. Indian airports with scheduled departures, for @ft/domain (group routes). Small and dependency
// free, so the web app's client code can use it without the full catalogue.
const flown = india.filter((a) => a.weeklyDepartures > 0);
const sameCity = (a: { city: string }) => flown.filter((b) => b.city === a.city).length > 1;
const domainCities = flown
  .map((a) => ({
    code: a.code,
    // Two airports in one city (Goa): say which one.
    name: sameCity(a) ? `${a.city} (${DISAMBIGUATION[a.code] ?? a.name})` : a.city,
    state: a.regionName ?? '',
    // "Goa" alone keeps meaning the metro's first airport (Dabolim), as before Mopa opened.
    aliases:
      sameCity(a) && a.metro && METROS[a.metro]?.codes[0] === a.code
        ? [a.city.toLowerCase(), ...a.aliases]
        : a.aliases,
  }))
  .sort((x, y) => x.name.localeCompare(y.name));
const missingState = domainCities.filter((c) => !c.state).map((c) => c.code);
if (missingState.length) {
  console.error('Indian airports without a state:', missingState);
  process.exit(1);
}
writeFileSync(
  new URL('../../packages/domain/src/india-airports.ts', import.meta.url),
  `// Generated by scripts/data/import-flight-data.ts from OurAirports (public domain) and the DGCA
// schedule (${schedule.source.season}). Do not edit by hand: edit packages/flights/src/airports/india.ts.
import type { City } from './cities';

/** Indian airports with scheduled departures in the DGCA schedule, A–Z by name. */
export const INDIA_AIRPORTS: readonly City[] = ${JSON.stringify(domainCities, null, 2)};
`,
);

// 5. Report
const reasons: Record<string, number> = {};
for (const i of built.issues) reasons[i.reason] = (reasons[i.reason] ?? 0) + 1;
const departures = rows.filter((r) => r.kind === 'departure').length;
const report = `# Flight data import report

Generated by \`scripts/data/import-flight-data.ts\` on ${retrieved}. Do not edit by hand.

## Airports (OurAirports, public domain, retrieved ${retrieved})

- ${cat.airports.length} airports with an IATA code and scheduled service (or flown in the schedule below).
- ${india.length} of them in India; ${india.filter((a) => a.weeklyDepartures > 0).length} have departures in the DGCA schedule.

## Domestic schedule (DGCA, ${schedule.source.season}, published ${published}, retrieved ${retrieved})

Covers ${coversFrom} to ${coversTo}. Weekly counts use the week starting ${referenceWeek}.

| File | Operator | Rows | Rows not understood |
| --- | --- | ---: | ---: |
${files.map((f) => `| ${f.file} | ${f.operator} | ${f.rows} | ${f.issues} |`).join('\n')}

- ${rows.length} rows: ${departures} departures and ${rows.length - departures} arrivals, under ${stations.codes.size} station headings.
- ${built.legs.length} legs built by joining each departure with the arrival of the same flight.
- Departure rows left out: ${Object.entries(reasons)
  .map(([r, n]) => `${n} (${r})`)
  .join(', ')}. "no arrival row" means the destination station's list has no arrival for that flight
  and date range, so its arrival time is unknown; "faster than possible" means every arrival row
  would make the flight quicker than 15 min plus the distance at 800 km/h (a row from another rotation of
  the same flight number). Neither kind is shown.
- Station codes fixed by hand: ${Object.entries(DGCA_STATION_OVERRIDES)
  .map(([s, c]) => `${s}=${c}`)
  .join(', ')}.
`;
writeFileSync(new URL('IMPORT_REPORT.md', out), report);
console.log(report);
