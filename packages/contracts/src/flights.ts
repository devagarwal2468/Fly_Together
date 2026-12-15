import { z } from 'zod';
import { IsoDate } from './primitives';

/** One or more IATA airport codes, comma-separated ("HYD", "GOI,GOX"). Upper-cased, deduplicated. */
export const AirportCodes = z
  .string()
  .trim()
  .min(3)
  .max(40)
  .transform((s) => [
    ...new Set(
      s
        .toUpperCase()
        .split(',')
        .map((c) => c.trim()),
    ),
  ])
  .pipe(
    z
      .array(z.string().regex(/^[A-Z]{3}$/, 'Use 3-letter IATA airport codes'))
      .min(1)
      .max(6, 'At most 6 airports'),
  );

export const AirportSearchQuery = z.object({
  q: z.string().trim().min(1).max(60),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});
export type AirportSearchQuery = z.infer<typeof AirportSearchQuery>;

export const AirportDto = z.object({
  code: z.string(),
  name: z.string(),
  city: z.string(),
  country: z.string(),
  countryName: z.string(),
  /** Metro key when the city has several airports ("GOA"). */
  metro: z.string().optional(),
});
export type AirportDto = z.infer<typeof AirportDto>;

/** A search suggestion: one airport, or every airport of a city ("Goa — all airports"). */
export const PlaceDto = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('airport'), airport: AirportDto }),
  z.object({
    kind: z.literal('metro'),
    key: z.string(),
    name: z.string(),
    country: z.string(),
    airports: z.array(AirportDto),
  }),
]);
export type PlaceDto = z.infer<typeof PlaceDto>;

export const FlightSearchQuery = z.object({
  from: AirportCodes,
  to: AirportCodes,
  date: IsoDate,
  maxStops: z.coerce.number().int().min(0).max(2).default(2),
});
export type FlightSearchQuery = z.infer<typeof FlightSearchQuery>;

export const FlightLegDto = z.object({
  airline: z.string(),
  airlineName: z.string(),
  flightNumber: z.string(),
  from: z.string(),
  to: z.string(),
  /** Local dates and times (IST for the domestic schedule). */
  departDate: IsoDate,
  departTime: z.string(),
  arriveDate: IsoDate,
  arriveTime: z.string(),
  durationMin: z.number().int(),
  aircraft: z.string(),
});
export type FlightLegDto = z.infer<typeof FlightLegDto>;

export const ConnectionDto = z.object({
  airport: z.string(),
  city: z.string(),
  waitMin: z.number().int(),
  /** through: same flight continues; same-airline: change plane; self-transfer: change airline. */
  kind: z.enum(['through', 'same-airline', 'self-transfer']),
});
export type ConnectionDto = z.infer<typeof ConnectionDto>;

export const ItineraryDto = z.object({
  id: z.string(),
  legs: z.array(FlightLegDto).min(1),
  connections: z.array(ConnectionDto),
  durationMin: z.number().int(),
  stops: z.number().int(),
  selfTransfer: z.boolean(),
  arrivesNextDay: z.boolean(),
  distanceKm: z.number().int(),
  /** Labels for the cards: best overall, fastest, earliest arrival. */
  tags: z.array(z.enum(['best', 'fastest', 'earliest'])),
});
export type ItineraryDto = z.infer<typeof ItineraryDto>;

export const ScheduleSourceDto = z.object({
  name: z.string(),
  season: z.string(),
  publishedDate: IsoDate,
  retrievedDate: IsoDate,
  url: z.string(),
  coversFrom: IsoDate,
  coversTo: IsoDate,
  note: z.string(),
});
export type ScheduleSourceDto = z.infer<typeof ScheduleSourceDto>;

export const RouteAirlineDto = z.object({
  code: z.string(),
  name: z.string(),
  /** Direct flights a week on the route, in the week of the search date. */
  directPerWeek: z.number().int(),
});

export const FlightSearchResponse = z.object({
  from: z.array(AirportDto),
  to: z.array(AirportDto),
  date: IsoDate,
  /**
   * covered: the schedule covers the trip. international: no schedule data outside India yet.
   * outside-dates: the date is outside the published season.
   */
  coverage: z.enum(['covered', 'international', 'outside-dates']),
  source: ScheduleSourceDto,
  summary: z.object({
    directThatDay: z.number().int(),
    directPerWeek: z.number().int(),
    airlines: z.array(RouteAirlineDto),
    distanceKm: z.number().int(),
  }),
  itineraries: z.array(ItineraryDto),
  /** No fare source is connected yet: prices are never invented. */
  fares: z.object({ status: z.enum(['not-connected']) }),
});
export type FlightSearchResponse = z.infer<typeof FlightSearchResponse>;
