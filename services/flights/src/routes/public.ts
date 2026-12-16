import type { FastifyInstance } from 'fastify';
import {
  AirportSearchQuery,
  CalendarQuery,
  ExploreQuery,
  FareQuery,
  FlightSearchQuery,
} from '@ft/contracts';
import { ValidationError } from '@ft/platform';
import { z } from 'zod';
import type { FareService } from '../fares/fare-service';
import type { FlightService } from '../flight-service';

const CodeParams = z.object({ code: z.string().regex(/^[A-Za-z]{3}$/, 'Use a 3-letter code') });

export interface PublicRouteOptions {
  service: FlightService;
  fares: FareService;
  /** Cache-Control max-age for answers that only change when the data files change. */
  cacheSeconds: number;
}

/** Everything here is public reference data: no sign-in, no personal data. */
export function publicRoutes(app: FastifyInstance, o: PublicRouteOptions): void {
  const cache = `public, max-age=${o.cacheSeconds}`;

  app.get('/airports/search', async (req, reply) => {
    const { q, limit } = AirportSearchQuery.parse(req.query);
    reply.header('cache-control', cache);
    return { places: o.service.places(q, limit) };
  });

  app.get('/airports/:code', async (req, reply) => {
    const { code } = CodeParams.parse(req.params);
    reply.header('cache-control', cache);
    return o.service.airport(code);
  });

  app.get('/flights/search', async (req, reply) => {
    const result = o.service.search(FlightSearchQuery.parse(req.query));
    reply.header('cache-control', cache);
    return result;
  });

  /**
   * Live prices. Codes are checked against the catalogue first, so a fare search is only ever
   * spent on real airports. Cached privately for 10 minutes: prices move.
   */
  app.get('/flights/fares', async (req, reply) => {
    const q = FareQuery.parse(req.query);
    const from = o.service.airports(q.from, 'from');
    const to = o.service.airports(q.to, 'to');
    if (from.some((a) => to.some((b) => a.code === b.code))) {
      throw new ValidationError('Origin and destination must differ', [
        { path: 'to', message: 'Origin and destination must differ' },
      ]);
    }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const last = new Date(`${today}T00:00:00Z`);
    last.setUTCDate(last.getUTCDate() + 330);
    if (q.date < today || q.date > last.toISOString().slice(0, 10)) {
      throw new ValidationError('Fares are available from today to about 11 months ahead', [
        { path: 'date', message: 'Choose a date from today to about 11 months ahead' },
      ]);
    }
    const result = await o.fares.fares(
      from.map((a) => a.code),
      to.map((a) => a.code),
      q.date,
    );
    reply.header('cache-control', result.status === 'ok' ? 'private, max-age=600' : 'no-store');
    return result;
  });

  /**
   * Destinations in an area ("anywhere", a country or a state) from the origin. Schedule facts
   * plus prices already fetched; never spends a fare search. Short private cache: prices change.
   */
  app.get('/flights/explore', async (req, reply) => {
    const result = o.service.explore(ExploreQuery.parse(req.query), (f, t, d) =>
      o.fares.peek(f, t, d),
    );
    reply.header('cache-control', 'public, max-age=300');
    return result;
  });

  /** Day-by-day direct flights and already-fetched prices for a route (date strip, calendar). */
  app.get('/flights/calendar', async (req, reply) => {
    const result = o.service.calendar(CalendarQuery.parse(req.query), (f, t, d) =>
      o.fares.peek(f, t, d),
    );
    reply.header('cache-control', 'public, max-age=300');
    return result;
  });

  /** Recently checked prices (no new search is spent here). */
  app.get('/flights/deals', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    const city = (codes: string[]) => {
      try {
        return o.service.airports(codes.slice(0, 1), 'from')[0]?.city;
      } catch {
        return undefined;
      }
    };
    return {
      deals: o.fares.recent().map((d) => ({ ...d, fromCity: city(d.from), toCity: city(d.to) })),
    };
  });

  app.get('/flights/source', async (_req, reply) => {
    reply.header('cache-control', cache);
    return { schedule: o.service.source, airports: o.service.airportCount };
  });
}
