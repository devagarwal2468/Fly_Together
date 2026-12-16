import 'server-only';
import {
  CalendarResponse,
  ExploreResponse,
  FareDealsResponse,
  FareResponse,
  FlightSearchResponse,
  PlaceDto,
} from '@ft/contracts';
import { z } from 'zod';
import { api } from './client';

const PlaceList = z.object({ places: z.array(PlaceDto) });

/** Airport and city suggestions for the From/To fields (public reference data). */
export function searchAirports(q: string, limit = 8) {
  return api('/api/airports/search', { query: { q, limit }, schema: PlaceList });
}

/** Scheduled direct and connecting flights for a route and date (DGCA schedule, no prices). */
export function searchFlights(q: { from: string; to: string; date: string }) {
  return api('/api/flights/search', {
    query: { from: q.from, to: q.to, date: q.date },
    schema: FlightSearchResponse,
  });
}

/** Live prices (Google Flights via SerpApi), cached and rationed by the flights service. */
export function searchFares(q: { from: string; to: string; date: string }) {
  return api('/api/flights/fares', {
    query: { from: q.from, to: q.to, date: q.date },
    schema: FareResponse,
  });
}

/** Prices checked in the last few hours (spends no fare search). */
export function getDeals() {
  return api('/api/flights/deals', { schema: FareDealsResponse });
}

/** Every destination in a state, a country or anywhere from an origin (schedule + known prices). */
export function exploreFlights(q: { from: string; to: string; date: string }) {
  return api('/api/flights/explore', {
    query: { from: q.from, to: q.to, date: q.date },
    schema: ExploreResponse,
  });
}

/** Direct flights per day and already-fetched prices for a route (spends no fare search). */
export function flightCalendar(q: { from: string; to: string; start: string; days: number }) {
  return api('/api/flights/calendar', {
    query: { from: q.from, to: q.to, start: q.start, days: q.days },
    schema: CalendarResponse,
  });
}
