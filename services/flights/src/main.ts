import { createLogger, installGracefulShutdown } from '@ft/platform';
import { buildApp } from './app';
import { loadFlightsConfig } from './config';
import { loadBundledData } from './data';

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
  });
  installGracefulShutdown(app);
  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((err: unknown) => {
  process.stderr.write(`flights failed to start: ${String(err)}\n`);
  process.exit(1);
});
