import type { FastifyInstance } from 'fastify';
import { createHttpServer, type Logger } from '@ft/platform';
import type { FlightsData } from './data';
import { FareService } from './fares/fare-service';
import type { FareStore } from './fares/file-store';
import type { FareSource } from './fares/serpapi';
import { FlightService } from './flight-service';
import { publicRoutes } from './routes/public';

export interface AppDeps {
  logger: Logger;
  data: FlightsData;
  cacheSize?: number;
  cacheSeconds?: number;
  /** Live fare source; null or absent means fares are "not connected". */
  fareSource?: FareSource | null;
  fares?: { cacheMinutes: number; dailyLimit: number; reserve: number; store?: FareStore };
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
  const fares = new FareService({
    source: deps.fareSource ?? null,
    logger: deps.logger,
    cacheMinutes: deps.fares?.cacheMinutes ?? 360,
    dailyLimit: deps.fares?.dailyLimit ?? 25,
    reserve: deps.fares?.reserve ?? 10,
    ...(deps.fares?.store ? { store: deps.fares.store } : {}),
  });
  publicRoutes(app, { service, fares, cacheSeconds: deps.cacheSeconds ?? 3600 });
  return app;
}
