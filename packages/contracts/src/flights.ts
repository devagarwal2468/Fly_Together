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

export const FareQuery = z.object({
  from: AirportCodes,
  to: AirportCodes,
  date: IsoDate,
});
export type FareQuery = z.infer<typeof FareQuery>;

/** One flight of a priced offer, as the fare source reports it (local times). */
export const FareLegDto = z.object({
  flightNumber: z.string(),
  airline: z.string(),
  from: z.string(),
  to: z.string(),
  departDate: IsoDate,
  departTime: z.string(),
  arriveDate: IsoDate,
  arriveTime: z.string(),
  durationMin: z.number().int(),
  aircraft: z.string(),
});
export type FareLegDto = z.infer<typeof FareLegDto>;

export const FareOfferDto = z.object({
  /** Normalised flight numbers in order ("6E374"), used to match scheduled itineraries. */
  key: z.string(),
  legs: z.array(FareLegDto).min(1),
  durationMin: z.number().int(),
  stops: z.number().int(),
  /** One adult, economy, in rupees. Null when the source lists the flight without a price. */
  price: z.number().int().nullable(),
});
export type FareOfferDto = z.infer<typeof FareOfferDto>;

/**
 * Live one-way economy prices for one adult. status: ok; not-connected (no fare source key);
 * limit-reached (the free search quota is being protected); unavailable (the source failed).
 */
export const FareResponse = z.object({
  status: z.enum(['ok', 'not-connected', 'limit-reached', 'unavailable']),
  source: z.object({ name: z.string(), url: z.string() }),
  currency: z.literal('INR'),
  /** When the prices were fetched (ISO time); prices change after that. */
  retrievedAt: z.string().nullable(),
  insights: z
    .object({
      lowest: z.number().int().nullable(),
      /** The source's own label: low, typical or high for this route. */
      level: z.string().nullable(),
      typicalLow: z.number().int().nullable(),
      typicalHigh: z.number().int().nullable(),
    })
    .nullable(),
  offers: z.array(FareOfferDto),
});
export type FareResponse = z.infer<typeof FareResponse>;

/** "6E 0374" -> "6E374": the form used to match flights across sources. */
export function flightKey(flightNumber: string): string {
  const m = /^\s*([A-Z0-9]{2})\s*0*(\d+[A-Z]?)\s*$/i.exec(flightNumber);
  return m
    ? `${m[1]!.toUpperCase()}${m[2]!.toUpperCase()}`
    : flightNumber.replace(/\s+/g, '').toUpperCase();
}

/** A route+date whose live price was checked recently (no new fare search is spent on deals). */
export const FareDealDto = z.object({
  from: z.array(z.string()),
  to: z.array(z.string()),
  /** City names for display ("London"), filled in by the flights service. */
  fromCity: z.string().optional(),
  toCity: z.string().optional(),
  date: IsoDate,
  lowest: z.number().int(),
  level: z.string().nullable(),
  typicalLow: z.number().int().nullable(),
  typicalHigh: z.number().int().nullable(),
  /** Below the usual range by this many rupees (0 when not below it). */
  belowTypicalBy: z.number().int(),
  retrievedAt: z.string(),
});
export type FareDealDto = z.infer<typeof FareDealDto>;
export const FareDealsResponse = z.object({ deals: z.array(FareDealDto) });
export type FareDealsResponse = z.infer<typeof FareDealsResponse>;
