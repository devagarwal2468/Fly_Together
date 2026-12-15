import type { FastifyInstance } from 'fastify';
import { createHttpServer, type Logger } from '@ft/platform';
import type { FlightsData } from './data';
import { FlightService } from './flight-service';
import { publicRoutes } from './routes/public';

export interface AppDeps {
  logger: Logger;
  data: FlightsData;
  cacheSize?: number;
  cacheSeconds?: number;
}

/** Composes the flights service (used by main.ts and tests). */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  // Everything is in memory: ready as soon as the data has loaded.
  const app = await createHttpServer({
    serviceName: 'flights',
    logger: deps.logger,
    readinessCheck: async () => true,
  });
  const service = new FlightService({
    airports: deps.data.airports,
    schedule: deps.data.schedule,
    ...(deps.cacheSize !== undefined ? { cacheSize: deps.cacheSize } : {}),
  });
  publicRoutes(app, { service, cacheSeconds: deps.cacheSeconds ?? 3600 });
  return app;
}
