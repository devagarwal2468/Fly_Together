import { Redis } from 'ioredis';
import { createJwksVerifier, createLogger, installGracefulShutdown } from '@ft/platform';
import { loadGatewayConfig } from './config';
import { buildApp } from './app';

/** Composition root: config → logger → buildApp → listen. The gateway owns no database. */
async function main(): Promise<void> {
  const config = loadGatewayConfig();
  const logger = createLogger({
    service: config.SERVICE_NAME,
    level: config.LOG_LEVEL,
    pretty: process.env.LOG_PRETTY === 'true',
  });
  // Settings from @fastify/rate-limit's guidance: fail fast so a slow Redis cannot stall requests.
  const rateLimitRedis = config.REDIS_URL
    ? new Redis(config.REDIS_URL, { connectTimeout: 500, maxRetriesPerRequest: 1 })
    : undefined;
  // An 'error' event with no listener would end the process; log it and keep serving.
  rateLimitRedis?.on('error', (err) => logger.warn({ err }, 'rate-limit redis unavailable'));
  if (!rateLimitRedis) logger.info('rate limits are per process (REDIS_URL not set)');
  const app = await buildApp({
    config,
    logger,
    verifyToken: createJwksVerifier(config.JWKS_URL),
    ...(rateLimitRedis ? { rateLimitRedis } : {}),
  });
  app.addHook('onClose', async () => {
    await rateLimitRedis?.quit();
  });
  installGracefulShutdown(app);
  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((err: unknown) => {
  process.stderr.write(`gateway failed to start: ${String(err)}\n`);
  process.exit(1);
});
