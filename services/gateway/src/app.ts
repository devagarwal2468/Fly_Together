import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import replyFrom from '@fastify/reply-from';
import {
  AppError,
  ValidationError,
  bearerToken,
  createHttpServer,
  type Logger,
  type TokenVerifier,
} from '@ft/platform';
import type { GatewayConfig } from './config';
import { hasUnsafePath } from './routes/route-table';
import { proxyRoutes } from './routes/proxy';
import { overviewRoute } from './routes/overview';
import { cachedCheck, upstreamMap, upstreamsLive } from './services/upstreams';
import { edgeClientResolver, type EdgeClientResolver } from './services/edge-client';

export interface GatewayDeps {
  config: GatewayConfig;
  logger: Logger;
  /** JWKS verifier in production; tests inject a local-key verifier. */
  verifyToken: TokenVerifier;
  /** Shared rate-limit counters across replicas (REDIS_URL). Absent: in-process counters. */
  rateLimitRedis?: Redis;
}

const isHealth = (req: FastifyRequest) => req.url.startsWith('/health/');

export async function buildApp(deps: GatewayDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const upstreams = upstreamMap(config);
  const edgeClient = edgeClientResolver(config.EDGE_PROXY_SECRET);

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

  // Without Redis the counters live in this process: right for one replica only. With Redis
  // every replica counts against the same budget. If Redis is unreachable, requests are let
  // through (skipOnError) rather than failing the whole site; the client logs each error.
  await app.register(rateLimit, {
    ...(deps.rateLimitRedis
      ? { redis: deps.rateLimitRedis, nameSpace: 'ft-gateway-rl:', skipOnError: true }
      : {}),
    global: true,
    max: config.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    keyGenerator: rateLimitKey(deps.verifyToken, edgeClient),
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
    edgeClient,
    timeoutMs: config.UPSTREAM_TIMEOUT_MS,
    authRateLimitMax: config.AUTH_RATE_LIMIT_MAX,
  });

  return app;
}

/**
 * Rate-limit bucket for a request. A verified access token gets the person their own bucket, so
 * people who share one public IPv4 address (carrier-grade NAT on mobile networks, a college
 * network) do not use up each other's budget. Anything else, including a token that fails
 * verification, counts against the client IP, so made-up tokens cannot buy fresh buckets. The
 * client IP is the one our web server vouches for (EDGE_PROXY_SECRET) or else Fastify's req.ip.
 */
export function rateLimitKey(
  verifyToken: TokenVerifier,
  edgeClient: EdgeClientResolver = () => undefined,
) {
  return async (req: FastifyRequest): Promise<string> => {
    const token = bearerToken(req);
    if (token) {
      try {
        return `user:${(await verifyToken(token)).sub}`;
      } catch {
        // fall through to the IP bucket
      }
    }
    return `ip:${edgeClient(req) ?? req.ip}`;
  };
}
