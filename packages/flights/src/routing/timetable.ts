import { addDays, minutesOf, runsOn } from '../schedule/time.js';
import type { ScheduledLeg } from '../schedule/types.js';

/** A leg on a particular date. Times are minutes from 00:00 IST on the search date. */
export interface DatedLeg {
  id: number;
  leg: ScheduledLeg;
  /** ISO date of departure (local). */
  date: string;
  dep: number;
  arr: number;
}

/**
 * The legs flying on a few consecutive days, indexed by origin and sorted by departure, so the
 * search can binary-search "first departure from X at or after t".
 */
export class Timetable {
  private readonly byOrigin = new Map<string, DatedLeg[]>();
  readonly legs: DatedLeg[] = [];

  /**
   * @param legs   the published schedule
   * @param date   the search date (ISO)
   * @param days   how many days from `date` to include (connections can run into the next day)
   */
  constructor(legs: readonly ScheduledLeg[], date: string, days = 2) {
    for (let i = 0; i < days; i += 1) {
      const day = addDays(date, i);
      // A flight number flies at most once a day from one airport; where the schedule repeats a
      // leg across overlapping date ranges, the first one wins.
      const seen = new Set<string>();
      for (const leg of legs) {
        if (!runsOn(leg, day)) continue;
        const key = `${leg.airline}${leg.number}|${leg.origin}|${leg.departure}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const dep = i * 1440 + minutesOf(leg.departure);
        const dated: DatedLeg = {
          id: this.legs.length,
          leg,
          date: day,
          dep,
          arr: dep + leg.durationMin,
        };
        this.legs.push(dated);
        const list = this.byOrigin.get(leg.origin) ?? [];
        list.push(dated);
        this.byOrigin.set(leg.origin, list);
      }
    }
    for (const list of this.byOrigin.values()) list.sort((a, b) => a.dep - b.dep || a.arr - b.arr);
  }

  /** Legs leaving `origin` with departure in [from, to], in departure order. */
  departures(origin: string, from: number, to = Infinity): DatedLeg[] {
    const list = this.byOrigin.get(origin);
    if (!list) return [];
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if ((list[mid] as DatedLeg).dep < from) lo = mid + 1;
      else hi = mid;
    }
    const out: DatedLeg[] = [];
    for (let i = lo; i < list.length; i += 1) {
      const l = list[i] as DatedLeg;
      if (l.dep > to) break;
      out.push(l);
    }
    return out;
  }
}
