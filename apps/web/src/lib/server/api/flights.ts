import 'server-only';
import { FareDealsResponse, FareResponse, FlightSearchResponse, PlaceDto } from '@ft/contracts';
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
