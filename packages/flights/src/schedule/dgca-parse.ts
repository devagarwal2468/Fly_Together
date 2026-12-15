/**
 * Parser for DGCA's "Approved Winter/Summer Schedule Domestic" PDFs (one file per airline, published on
 * dgca.gov.in). The PDFs are converted with `pdftotext -bbox`, which gives every word with its position;
 * this module turns those words into rows. It does no I/O so it can be tested on small fixtures.
 *
 * Layout (identical in all nine Winter 2026 files): a table with the columns below, grouped by station.
 * A station starts with a line holding only its name ("Agartala", "GOA MOPA"). Each row is either an
 * arrival at that station ("Arrival From" + time) or a departure from it ("Departure To" + time).
 */

export type Column =
  | 'sl'
  | 'flight'
  | 'operator'
  | 'aircraft'
  | 'frequency'
  | 'arrivalFrom'
  | 'arrivalTime'
  | 'departureTo'
  | 'departureTime'
  | 'effectiveFrom'
  | 'effectiveTo';

/**
 * Left edges (PDF points) of each column, read from the header row of the Winter 2026 files
 * ("Frequency" starts at x=324.6, "Arrival From" at 383.2, ...), moved a few points left because
 * cell text is centred and can start slightly before the header word.
 */
export const COLUMN_EDGES: readonly (readonly [Column, number])[] = [
  ['sl', 0],
  ['flight', 120],
  ['operator', 183],
  ['aircraft', 250],
  ['frequency', 320],
  ['arrivalFrom', 378],
  ['arrivalTime', 440],
  ['departureTo', 505],
  ['departureTime', 575],
  ['effectiveFrom', 640],
  ['effectiveTo', 700],
];

export interface Word {
  page: number;
  x: number;
  xMax: number;
  y: number;
  text: string;
}

export interface DgcaRow {
  /** Station heading the row sits under, as printed ("Goa", "GOA MOPA"). */
  station: string;
  /** Airline designator, e.g. "6E". */
  airline: string;
  /** Flight number without the designator, e.g. "744". */
  number: string;
  operatorCode: string;
  aircraft: string;
  /** ISO weekdays the row applies on (1 = Monday ... 7 = Sunday). */
  days: number[];
  kind: 'arrival' | 'departure';
  /** IATA code of the other airport (origin for an arrival, destination for a departure). */
  other: string;
  /** Local time HH:MM at this station. */
  time: string;
  /** ISO dates, inclusive. */
  validFrom: string;
  validTo: string;
  page: number;
}

export interface ParseIssue {
  page: number;
  station: string;
  text: string;
  reason: string;
}

export interface ParseResult {
  publishedDate: string | undefined;
  season: string | undefined;
  operator: string | undefined;
  rows: DgcaRow[];
  issues: ParseIssue[];
}

const decode = (s: string): string =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

/** Reads the words out of `pdftotext -bbox` HTML. */
export function wordsFromBbox(html: string): Word[] {
  const words: Word[] = [];
  let page = 0;
  const re =
    /<page\b[^>]*>|<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="[\d.]+">([^<]*)<\/word>/g;
  for (const m of html.matchAll(re)) {
    if (m[0].startsWith('<page')) {
      page += 1;
      continue;
    }
    words.push({
      page,
      x: Number(m[1]),
      y: Number(m[2]),
      xMax: Number(m[3]),
      text: decode(m[4] ?? ''),
    });
  }
  return words;
}

/** Groups words into visual lines (same page, baseline within 2 pt), left to right. */
export function linesOf(words: readonly Word[]): Word[][] {
  const sorted = [...words].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const lines: Word[][] = [];
  for (const w of sorted) {
    const last = lines.at(-1);
    const head = last?.[0];
    if (last && head && head.page === w.page && Math.abs(head.y - w.y) <= 2) last.push(w);
    else lines.push([w]);
  }
  for (const l of lines) l.sort((a, b) => a.x - b.x);
  return lines;
}

export function columnAt(x: number, xMax: number): Column {
  const centre = (x + xMax) / 2;
  let col: Column = 'sl';
  for (const [name, edge] of COLUMN_EDGES) if (centre >= edge) col = name;
  return col;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const CODE = /^[A-Z]{3}$/;
const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DAYS = /^[1-7]{1,7}$/;
const AIRLINE = /^[A-Z0-9]{2}$/;
const NUMBER = /^\d{1,4}[A-Z]?$/;

const isoDate = (s: string): string | undefined => {
  const m = DATE.exec(s);
  if (!m) return undefined;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo}-${d}`;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? undefined : iso;
};

const BOILERPLATE = [
  /^Director General/i,
  /^Aurbindo Marg/i,
  /^Tel No/i,
  /^Airport Movement Report/i,
  /^Published Date/i,
  /^Approved (Winter|Summer) Schedule/i,
  /^Operator -/i,
  /^Sl\. No/i,
  /^Departure Effective/i,
  /^Time From/i,
];

/** A station heading: one short line of letters with no serial number, e.g. "Goa" or "GOA MOPA". */
function stationName(text: string): string | undefined {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t || BOILERPLATE.some((re) => re.test(t))) return undefined;
  return /^[A-Za-z][A-Za-z .()&'-]{1,40}$/.test(t) ? t : undefined;
}

export function parseDgcaWords(words: readonly Word[]): ParseResult {
  const result: ParseResult = {
    publishedDate: undefined,
    season: undefined,
    operator: undefined,
    rows: [],
    issues: [],
  };
  let station = '';
  for (const line of linesOf(words)) {
    const text = line.map((w) => w.text).join(' ');
    const page = line[0]?.page ?? 0;
    const published = /Published Date:\s*(\d{2}\/\d{2}\/\d{4})/.exec(text);
    if (published?.[1]) result.publishedDate = isoDate(published[1]);
    const season = /Approved ((?:Winter|Summer) Schedule) Domestic/i.exec(text);
    if (season?.[1]) result.season = season[1];
    const op = /Operator - (.+)$/.exec(text);
    if (op?.[1]) result.operator = op[1].trim();

    if (!/^\d+$/.test(line[0]?.text ?? '')) {
      const name = stationName(text);
      if (name) station = name;
      continue;
    }

    const cells = new Map<Column, string[]>();
    for (const w of line) {
      const col = columnAt(w.x, w.xMax);
      cells.set(col, [...(cells.get(col) ?? []), w.text]);
    }
    const cell = (c: Column): string => (cells.get(c) ?? []).join(' ');
    const fail = (reason: string): void => {
      result.issues.push({ page, station, text, reason });
    };

    const [airline, number, ...extra] = cells.get('flight') ?? [];
    if (!airline || !number || extra.length || !AIRLINE.test(airline) || !NUMBER.test(number)) {
      fail('flight number');
      continue;
    }
    const freq = cell('frequency');
    if (!DAYS.test(freq) || new Set(freq).size !== freq.length) {
      fail('frequency');
      continue;
    }
    const validFrom = isoDate(cell('effectiveFrom'));
    const validTo = isoDate(cell('effectiveTo'));
    if (!validFrom || !validTo || validFrom > validTo) {
      fail('effective dates');
      continue;
    }
    const arrFrom = cell('arrivalFrom');
    const arrTime = cell('arrivalTime');
    const depTo = cell('departureTo');
    const depTime = cell('departureTime');
    const isArrival = arrFrom !== '' || arrTime !== '';
    const isDeparture = depTo !== '' || depTime !== '';
    if (isArrival === isDeparture) {
      fail(isArrival ? 'both arrival and departure' : 'neither arrival nor departure');
      continue;
    }
    const other = isArrival ? arrFrom : depTo;
    const time = isArrival ? arrTime : depTime;
    if (!CODE.test(other) || !TIME.test(time)) {
      fail('airport code or time');
      continue;
    }
    if (!station) {
      fail('row before any station heading');
      continue;
    }
    result.rows.push({
      station,
      airline,
      number,
      operatorCode: cell('operator'),
      aircraft: cell('aircraft'),
      days: [...freq].map(Number).sort((a, b) => a - b),
      kind: isArrival ? 'arrival' : 'departure',
      other,
      time,
      validFrom,
      validTo,
      page,
    });
  }
  return result;
}
