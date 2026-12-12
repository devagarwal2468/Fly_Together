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
  const app = await buildApp({
    config,
    logger,
    verifyToken: createJwksVerifier(config.JWKS_URL),
  });
  installGracefulShutdown(app);
  await app.listen({ host: config.HOST, port: config.PORT });
}

main().catch((err: unknown) => {
  process.stderr.write(`gateway failed to start: ${String(err)}\n`);
  process.exit(1);
});
