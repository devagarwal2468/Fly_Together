import type { FastifyInstance, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import replyFrom from '@fastify/reply-from';
import {
  AppError,
  ValidationError,
  createHttpServer,
  type Logger,
  type TokenVerifier,
} from '@ft/platform';
import type { GatewayConfig } from './config';
import { hasUnsafePath } from './routes/route-table';
import { proxyRoutes } from './routes/proxy';
import { overviewRoute } from './routes/overview';
import { cachedCheck, upstreamMap, upstreamsLive } from './services/upstreams';

export interface GatewayDeps {
  config: GatewayConfig;
  logger: Logger;
  /** JWKS verifier in production; tests inject a local-key verifier. */
  verifyToken: TokenVerifier;
}

const isHealth = (req: FastifyRequest) => req.url.startsWith('/health/');

export async function buildApp(deps: GatewayDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const upstreams = upstreamMap(config);

  const app = await createHttpServer({
    serviceName: 'gateway',
    logger: deps.logger,
    readinessCheck: cachedCheck(() => upstreamsLive(upstreams)),
    trustProxy: config.TRUST_PROXY,
    bodyLimitBytes: 64 * 1024,
  });

  // Path-confusion guard runs before routing decisions are acted on (also for 404s).
  app.addHook('onRequest', async (req) => {
    if (hasUnsafePath(req.url)) throw new ValidationError('Invalid characters in request path');
  });

  const allowAny = config.CORS_ORIGINS.includes('*'); // rejected by config in production
  const allowed = new Set(config.CORS_ORIGINS);
  await app.register(cors, {
    origin: (origin, cb) => cb(null, allowAny || (origin !== undefined && allowed.has(origin))),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-request-id'],
    exposedHeaders: ['x-request-id', 'retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining'],
    credentials: false,
    maxAge: 600,
  });

  // In-memory store: correct for one replica only. Use a Redis store before scaling out.
  await app.register(rateLimit, {
    global: true,
    max: config.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    allowList: (req) => isHealth(req),
    errorResponseBuilder: () => new AppError(429, 'RATE_LIMITED', 'Too many requests, slow down'),
  });

  await app.register(replyFrom, { disableRequestLogging: true });

  overviewRoute(app, {
    upstreams,
    verifyToken: deps.verifyToken,
    timeoutMs: config.UPSTREAM_TIMEOUT_MS,
  });
  proxyRoutes(app, {
    upstreams,
    trustProxy: Boolean(config.TRUST_PROXY),
    timeoutMs: config.UPSTREAM_TIMEOUT_MS,
    authRateLimitMax: config.AUTH_RATE_LIMIT_MAX,
  });

  return app;
}
