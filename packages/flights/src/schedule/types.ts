/** One leg of a published schedule, repeating on some weekdays within a date range. */
export interface ScheduledLeg {
  /** Airline designator, e.g. "6E". */
  airline: string;
  /** Flight number without the designator. */
  number: string;
  /** IATA codes. */
  origin: string;
  destination: string;
  /** Local departure time HH:MM at the origin. */
  departure: string;
  /** Block time in minutes (arrival local time minus departure local time; all of India is IST). */
  durationMin: number;
  /** Weekday mask of the departure: bit 0 = Monday ... bit 6 = Sunday. */
  days: number;
  /** ISO dates of the first and last departure, inclusive. */
  validFrom: string;
  validTo: string;
  aircraft: string;
}

/** Where a schedule came from, shown next to every result. */
export interface ScheduleSource {
  name: string;
  season: string;
  /** ISO date the publisher dated the schedule. */
  publishedDate: string;
  /** ISO date we downloaded it. */
  retrievedDate: string;
  url: string;
  coversFrom: string;
  coversTo: string;
  note: string;
}

export interface Schedule {
  source: ScheduleSource;
  /** Airline designator → display name. */
  airlines: Record<string, string>;
  legs: ScheduledLeg[];
}
