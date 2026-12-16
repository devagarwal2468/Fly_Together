import type { Schedule, ScheduledLeg, ScheduleSource } from './types.js';

/**
 * Bundled schedule file format. Legs are stored as tuples to keep the file small (about 9,000 legs);
 * `decodeSchedule` validates every tuple so a damaged file fails at start-up, not mid-search.
 */
export type LegTuple = [
  airline: string,
  number: string,
  origin: string,
  destination: string,
  departure: string,
  durationMin: number,
  days: number,
  validFrom: string,
  validTo: string,
  aircraft: string,
];

export interface ScheduleFile {
  format: 'ft-schedule/1';
  source: ScheduleSource;
  airlines: Record<string, string>;
  legs: LegTuple[];
}

export function encodeSchedule(s: Schedule): ScheduleFile {
  return {
    format: 'ft-schedule/1',
    source: s.source,
    airlines: s.airlines,
    legs: s.legs.map((l) => [
      l.airline,
      l.number,
      l.origin,
      l.destination,
      l.departure,
      l.durationMin,
      l.days,
      l.validFrom,
      l.validTo,
      l.aircraft,
    ]),
  };
}

const CODE = /^[A-Z]{3}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function decodeSchedule(file: unknown): Schedule {
  const f = file as Partial<ScheduleFile> | null;
  if (!f || f.format !== 'ft-schedule/1' || !Array.isArray(f.legs) || !f.source || !f.airlines) {
    throw new Error('Not an ft-schedule/1 file');
  }
  const legs: ScheduledLeg[] = f.legs.map((t, i) => {
    const [airline, number, origin, destination, departure, durationMin, days, from, to, aircraft] =
      t;
    const ok =
      typeof airline === 'string' &&
      typeof number === 'string' &&
      CODE.test(origin) &&
      CODE.test(destination) &&
      origin !== destination &&
      TIME.test(departure) &&
      Number.isInteger(durationMin) &&
      durationMin > 0 &&
      Number.isInteger(days) &&
      days > 0 &&
      days < 128 &&
      DATE.test(from) &&
      DATE.test(to) &&
      from <= to &&
      typeof aircraft === 'string';
    if (!ok) throw new Error(`Schedule leg ${i} is malformed: ${JSON.stringify(t)}`);
    return {
      airline,
      number,
      origin,
      destination,
      departure,
      durationMin,
      days,
      validFrom: from,
      validTo: to,
      aircraft,
    };
  });
  return { source: f.source, airlines: f.airlines, legs };
}
