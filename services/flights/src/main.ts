import { createLogger, installGracefulShutdown } from '@ft/platform';
import { buildApp } from './app';
import { loadFlightsConfig } from './config';
import { loadBundledData } from './data';
import { fileFareStore } from './fares/file-store';
import { SerpApiFareSource } from './fares/serpapi';

/** Composition root: config → logger → data → buildApp → listen. */
async function main(): Promise<void> {
  const config = loadFlightsConfig();
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: process.env.LOG_PRETTY === 'true',
  });
  const data = loadBundledData();
  logger.info(
    {
      airports: data.airports.length,
      legs: data.schedule.legs.length,
      schedule: `${data.schedule.source.season} (${data.schedule.source.coversFrom} to ${data.schedule.source.coversTo})`,
    },
    'flight data loaded',
  );
  const app = await buildApp({
    logger,
    data,
    cacheSize: config.SEARCH_CACHE_SIZE,
    cacheSeconds: config.PUBLIC_CACHE_SECONDS,
    fareSource: config.SERPAPI_API_KEY
      ? new SerpApiFareSource({ apiKey: config.SERPAPI_API_KEY })
      : null,
    fares: {
      cacheMinutes: config.FARE_CACHE_MINUTES,
      dailyLimit: config.FARE_DAILY_LIMIT,
      reserve: config.FARE_SEARCH_RESERVE,
      ...(config.FARE_CACHE_FILE ? { store: fileFareStore(config.FARE_CACHE_FILE) } : {}),
    },
  });
  logger.info({ fares: config.SERPAPI_API_KEY ? 'serpapi' : 'not connected' }, 'fare source');
  installGracefulShutdown(app);
  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((err: unknown) => {
  process.stderr.write(`flights failed to start: ${String(err)}\n`);
  process.exit(1);
});
