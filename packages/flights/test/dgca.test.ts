import { describe, expect, it } from 'vitest';
import {
  buildLegs,
  plausibleMinBlock,
  resolveStationCodes,
  shiftMask,
} from '../src/schedule/dgca-build.js';
import {
  columnAt,
  parseDgcaWords,
  wordsFromBbox,
  type DgcaRow,
} from '../src/schedule/dgca-parse.js';

/**
 * Builds `pdftotext -bbox` HTML in the DGCA layout. Column x positions are the ones measured in the
 * Winter 2026 PDFs (e.g. frequency cells start at 325.8, codes in "Arrival From" at ~398).
 */
const X = {
  sl: 86.9,
  airline: 134.6,
  number: 149.6,
  operator: 205.3,
  aircraft: 263.1,
  aircraft2: 290.1,
  frequency: 325.8,
  arrivalFrom: 398,
  arrivalTime: 458,
  departureTo: 527,
  departureTime: 594,
  effectiveFrom: 652,
  effectiveTo: 712,
};
let y = 400;
const word = (x: number, text: string, width = 24) =>
  `<word xMin="${x}" yMin="${y}" xMax="${x + width}" yMax="${y + 10}">${text}</word>`;
const header = (text: string) => {
  y += 18;
  return word(300, text, 60);
};
const row = (
  sl: number,
  flight: string,
  days: string,
  arrival: [string, string] | null,
  departure: [string, string] | null,
  from: string,
  to: string,
) => {
  y += 18;
  const [airline, number] = flight.split(' ') as [string, string];
  return [
    word(X.sl, String(sl), 6),
    word(X.airline, airline, 12),
    word(X.number, number),
    word(X.operator, 'IGO'),
    word(X.aircraft, 'A'),
    word(X.aircraft2, '320', 18),
    word(X.frequency, days, days.length * 6),
    ...(arrival ? [word(X.arrivalFrom, arrival[0]), word(X.arrivalTime, arrival[1], 25)] : []),
    ...(departure
      ? [word(X.departureTo, departure[0]), word(X.departureTime, departure[1], 25)]
      : []),
    word(X.effectiveFrom, from, 50),
    word(X.effectiveTo, to, 50),
  ].join('');
};
const page = (...parts: string[]) => `<page width="822" height="1191">${parts.join('\n')}</page>`;

// As in the PDFs: the publication date on its own line, then title and operator on one line.
const top = (): string => {
  y = 228;
  const published = [word(57, 'Published', 47), word(107, 'Date:22/10/2026', 80)];
  y = 310;
  return [
    ...published,
    word(57, 'Approved', 48),
    word(108, 'Winter', 33),
    word(144, 'Schedule', 44),
    word(191, 'Domestic', 46),
    word(542, 'Operator', 43),
    word(588, '-', 4),
    word(595, 'INTERGLOBE', 60),
    word(657, 'AVIATION', 50),
  ].join('');
};

describe('parseDgcaWords', () => {
  it('reads stations, arrivals and departures with their weekdays and dates', () => {
    const html = page(
      top(),
      header('Goa'),
      row(1, '6E 744', '1234567', null, ['HYD', '07:15'], '25/10/2026', '27/03/2027'),
      row(2, '6E 407', '6', null, ['HYD', '16:00'], '31/10/2026', '27/03/2027'),
      header('Hyderabad'),
      row(1, '6E 744', '1234567', ['GOI', '08:20'], null, '25/10/2026', '27/03/2027'),
    );
    const r = parseDgcaWords(wordsFromBbox(html));
    expect(r.issues).toEqual([]);
    expect(r.publishedDate).toBe('2026-10-22');
    expect(r.season).toBe('Winter Schedule');
    expect(r.operator).toBe('INTERGLOBE AVIATION');
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]).toMatchObject({
      station: 'Goa',
      airline: '6E',
      number: '744',
      aircraft: 'A 320',
      days: [1, 2, 3, 4, 5, 6, 7],
      kind: 'departure',
      other: 'HYD',
      time: '07:15',
      validFrom: '2026-10-25',
      validTo: '2027-03-27',
    });
    expect(r.rows[1]?.days).toEqual([6]);
    expect(r.rows[2]).toMatchObject({
      station: 'Hyderabad',
      kind: 'arrival',
      other: 'GOI',
      time: '08:20',
    });
  });

  it('reports rows it cannot read instead of guessing', () => {
    const html = page(
      top(),
      header('Goa'),
      row(1, '6E 744', '1288', null, ['HYD', '07:15'], '25/10/2026', '27/03/2027'), // bad days
      row(2, '6E 745', '1234567', null, ['HYD', '25:15'], '25/10/2026', '27/03/2027'), // bad time
      row(3, '6E 746', '1234567', null, ['HYD', '07:15'], '31/02/2027', '27/03/2027'), // bad date
      row(4, '6E 747', '1234567', ['BOM', '06:00'], ['HYD', '07:15'], '25/10/2026', '27/03/2027'),
    );
    const r = parseDgcaWords(wordsFromBbox(html));
    expect(r.rows).toEqual([]);
    expect(r.issues.map((i) => i.reason)).toEqual([
      'frequency',
      'airport code or time',
      'effective dates',
      'both arrival and departure',
    ]);
  });

  it('decodes HTML entities in words', () => {
    const words = wordsFromBbox(page('<word xMin="1" yMin="2" xMax="3" yMax="4">A&amp;B</word>'));
    expect(words[0]?.text).toBe('A&B');
  });

  it('assigns a word to the column its centre falls in', () => {
    expect(columnAt(325.8, 367.8)).toBe('frequency');
    expect(columnAt(398, 422)).toBe('arrivalFrom');
    expect(columnAt(527, 551)).toBe('departureTo');
  });
});

const r = (
  p: Partial<DgcaRow> & Pick<DgcaRow, 'station' | 'number' | 'kind' | 'other' | 'time'>,
): DgcaRow => ({
  airline: '6E',
  operatorCode: 'IGO',
  aircraft: 'A 320',
  days: [1, 2, 3, 4, 5, 6, 7],
  validFrom: '2026-10-25',
  validTo: '2027-03-27',
  page: 1,
  ...p,
});

/** A small network: Goa (GOI), Mopa (GOX) and Hyderabad (HYD), each flight listed at both ends. */
const ROWS: DgcaRow[] = [
  r({ station: 'Goa', number: '1', kind: 'departure', other: 'HYD', time: '07:15' }),
  r({ station: 'Hyderabad', number: '1', kind: 'arrival', other: 'GOI', time: '08:20' }),
  r({ station: 'Goa', number: '2', kind: 'departure', other: 'HYD', time: '13:35' }),
  r({ station: 'Hyderabad', number: '2', kind: 'arrival', other: 'GOI', time: '14:30' }),
  r({ station: 'Goa', number: '3', kind: 'departure', other: 'HYD', time: '17:20' }),
  r({ station: 'Hyderabad', number: '3', kind: 'arrival', other: 'GOI', time: '18:25' }),
  r({ station: 'Hyderabad', number: '4', kind: 'departure', other: 'GOX', time: '09:00' }),
  r({ station: 'GOA MOPA', number: '4', kind: 'arrival', other: 'HYD', time: '10:10' }),
  r({ station: 'Hyderabad', number: '5', kind: 'departure', other: 'GOX', time: '12:00' }),
  r({ station: 'GOA MOPA', number: '5', kind: 'arrival', other: 'HYD', time: '13:10' }),
  r({ station: 'Hyderabad', number: '6', kind: 'departure', other: 'GOX', time: '19:00' }),
  r({ station: 'GOA MOPA', number: '6', kind: 'arrival', other: 'HYD', time: '20:10' }),
];

describe('resolveStationCodes', () => {
  it('learns each heading’s code from the rows pointing at it', () => {
    const { codes, unresolved } = resolveStationCodes(ROWS);
    expect(unresolved).toEqual([]);
    expect(Object.fromEntries(codes)).toEqual({
      Goa: 'GOI',
      Hyderabad: 'HYD',
      'GOA MOPA': 'GOX',
    });
  });

  it('leaves a heading unresolved without a clear majority, and takes an override', () => {
    const few = ROWS.slice(0, 2);
    expect(
      resolveStationCodes(few)
        .unresolved.map((u) => u.station)
        .sort(),
    ).toEqual(['Goa', 'Hyderabad']);
    expect(resolveStationCodes(few, { Goa: 'GOI', Hyderabad: 'HYD' }).codes.get('Goa')).toBe('GOI');
  });
});

describe('buildLegs', () => {
  const codes = new Map([
    ['Goa', 'GOI'],
    ['Hyderabad', 'HYD'],
    ['GOA MOPA', 'GOX'],
  ]);

  it('joins each departure with its arrival', () => {
    const { legs, issues } = buildLegs(ROWS, codes);
    expect(issues).toEqual([]);
    expect(legs).toHaveLength(6);
    expect(legs.find((l) => l.number === '1')).toMatchObject({
      origin: 'GOI',
      destination: 'HYD',
      departure: '07:15',
      durationMin: 65,
      days: 0b1111111,
    });
  });

  it('never pairs an arrival that would be faster than possible (S5 181 BLR→GOX in 20 min)', () => {
    const rows = [
      r({
        station: 'Goa',
        number: '181',
        kind: 'departure',
        other: 'HYD',
        time: '08:10',
        days: [1],
      }),
      // Another rotation of the same number lands at 08:30: 20 minutes for 515 km.
      r({
        station: 'Hyderabad',
        number: '181',
        kind: 'arrival',
        other: 'GOI',
        time: '08:30',
        days: [1],
      }),
    ];
    const floor = () => plausibleMinBlock(515);
    expect(buildLegs(rows, codes).legs).toHaveLength(1); // without the floor it is paired
    const { legs, issues } = buildLegs(rows, codes, { minBlockMin: floor });
    expect(legs).toEqual([]);
    expect(issues).toEqual([
      expect.objectContaining({ reason: 'only arrival times faster than possible' }),
    ]);
    // A real 65-minute Goa–Hyderabad flight stays.
    expect(buildLegs(ROWS, codes, { minBlockMin: floor }).legs).toHaveLength(6);
    expect(plausibleMinBlock(515)).toBe(54);
  });

  it('handles an arrival after midnight (the arrival row lists the next weekday)', () => {
    const rows = [
      r({
        station: 'Goa',
        number: '985',
        kind: 'departure',
        other: 'HYD',
        time: '23:05',
        days: [5],
      }),
      r({
        station: 'Hyderabad',
        number: '985',
        kind: 'arrival',
        other: 'GOI',
        time: '00:10',
        days: [6],
      }),
    ];
    const { legs } = buildLegs(rows, codes);
    expect(legs).toEqual([expect.objectContaining({ durationMin: 65, days: 0b0010000 })]);
  });

  it('pairs each day with its own rotation, not the next morning’s arrival (IX 2409)', () => {
    const rows = [
      r({
        station: 'Goa',
        number: '2409',
        kind: 'departure',
        other: 'HYD',
        time: '06:50',
        days: [5, 6],
      }),
      r({
        station: 'Goa',
        number: '2409',
        kind: 'departure',
        other: 'HYD',
        time: '12:05',
        days: [1, 2, 3, 4, 7],
      }),
      r({
        station: 'Hyderabad',
        number: '2409',
        kind: 'arrival',
        other: 'GOI',
        time: '08:30',
        days: [5, 6],
      }),
      r({
        station: 'Hyderabad',
        number: '2409',
        kind: 'arrival',
        other: 'GOI',
        time: '13:35',
        days: [1, 2, 3, 4, 7],
      }),
    ];
    const { legs } = buildLegs(rows, codes);
    expect(legs.map((l) => [l.departure, l.durationMin]).sort()).toEqual([
      ['06:50', 100],
      ['12:05', 90],
    ]);
  });

  it('keeps date ranges split across rows (6E 985 on the last day of the season)', () => {
    const rows = [
      r({ station: 'Goa', number: '985', kind: 'departure', other: 'HYD', time: '23:05' }),
      r({
        station: 'Hyderabad',
        number: '985',
        kind: 'arrival',
        other: 'GOI',
        time: '00:10',
        validFrom: '2026-10-26',
        validTo: '2027-03-26',
      }),
      r({
        station: 'Hyderabad',
        number: '985',
        kind: 'arrival',
        other: 'GOI',
        time: '00:10',
        days: [6],
        validFrom: '2027-03-27',
        validTo: '2027-03-27',
      }),
    ];
    const { legs } = buildLegs(rows, codes);
    // Departures 25 Oct–25 Mar every day, and Friday 26 Mar (arriving Saturday 27 Mar).
    expect(legs.map((l) => [l.validFrom, l.validTo, l.days]).sort()).toEqual([
      ['2026-10-25', '2027-03-25', 0b1111111],
      ['2027-03-26', '2027-03-26', 0b0010000],
    ]);
  });

  it('reports a departure with no matching arrival and leaves it out', () => {
    const rows = [
      r({ station: 'Goa', number: '9', kind: 'departure', other: 'HYD', time: '10:00' }),
    ];
    const { legs, issues } = buildLegs(rows, codes);
    expect(legs).toEqual([]);
    expect(issues).toEqual([{ flight: '6E 9', station: 'Goa', reason: 'no arrival row' }]);
  });
});

describe('shiftMask', () => {
  it('rotates weekday bits', () => {
    expect(shiftMask(0b1000000, 1)).toBe(0b0000001); // Sunday + 1 = Monday
    expect(shiftMask(0b0000001, -1)).toBe(0b1000000);
    expect(shiftMask(0b1111111, 3)).toBe(0b1111111);
  });
});
