import type { FastifyInstance } from 'fastify';
import { AirportSearchQuery, FlightSearchQuery } from '@ft/contracts';
import { z } from 'zod';
import type { FlightService } from '../flight-service';

const CodeParams = z.object({ code: z.string().regex(/^[A-Za-z]{3}$/, 'Use a 3-letter code') });

export interface PublicRouteOptions {
  service: FlightService;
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

  app.get('/flights/source', async (_req, reply) => {
    reply.header('cache-control', cache);
    return { schedule: o.service.source, airports: o.service.airportCount };
  });
}
