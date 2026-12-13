import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ErrorResponse } from '@ft/contracts';
import { NotFoundError } from '@ft/platform';
import { resolveRoute } from './route-table';
import { upstreamRequestHeaders } from '../services/upstream-headers';
import type { UpstreamMap } from '../services/upstreams';
import type { EdgeClientResolver } from '../services/edge-client';

/**
 * Credential endpoints, each with its own per-IP budget of AUTH_RATE_LIMIT_MAX a minute. The
 * phone verification POSTs are here too (F6): each send costs an SMS and each confirm is a guess
 * at a 6-digit code. Identity adds its own per-account, per-number and per-IP daily caps.
 */
export const AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/me/phone/verification',
  '/api/me/phone/verification/resend',
  '/api/me/phone/verification/confirm',
] as const;

export interface ProxyOptions {
  upstreams: UpstreamMap;
  trustProxy: boolean;
  /** The visitor address our web server vouches for (EDGE_PROXY_SECRET), if any. */
  edgeClient?: EdgeClientResolver;
  timeoutMs: number;
  authRateLimitMax: number;
}

/** Minimal reply shape so it works for reply-from's (raw-server-generic) reply type too. */
interface ErrorReply {
  request: { id: string; log: FastifyBaseLogger };
  code(statusCode: number): { send(body: unknown): unknown };
}

function unavailable(reply: ErrorReply, err: unknown) {
  reply.request.log.warn({ err }, 'upstream request failed');
  const body: ErrorResponse = {
    error: {
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'A dependent service is unavailable, please retry shortly',
      requestId: reply.request.id,
    },
  };
  return reply.code(503).send(body);
}

/** Registers the public /api/* surface. Targets are built only from the fixed route table. */
export function proxyRoutes(app: FastifyInstance, o: ProxyOptions): void {
  const handler = async (req: FastifyRequest, reply: FastifyReply) => {
    const q = req.url.indexOf('?');
    const pathname = q === -1 ? req.url : req.url.slice(0, q);
    const search = q === -1 ? '' : req.url.slice(q);
    const route = resolveRoute(pathname);
    if (!route) throw new NotFoundError('Route not found');

    return reply.from(`${o.upstreams[route.upstream]}${route.path}${search}`, {
      timeout: o.timeoutMs,
      retriesCount: 0,
      maxRetriesOn503: 0,
      rewriteRequestHeaders: (r, headers) =>
        upstreamRequestHeaders(
          {
            id: r.id,
            ips: r.ips ?? [r.ip],
            edgeClient: o.edgeClient?.(req),
            protocol: r.protocol,
            host: r.host,
          },
          headers,
          { trustProxy: o.trustProxy },
        ),
      onError: (rep, { error }) => unavailable(rep, error),
    });
  };

  // Credential endpoints get their own, much lower per-IP budget (see AUTH_PATHS).
  for (const path of AUTH_PATHS) {
    app.post(
      path,
      { config: { rateLimit: { max: o.authRateLimitMax, timeWindow: '1 minute' } } },
      handler,
    );
  }
  // OPTIONS is answered by @fastify/cors and never proxied.
  app.route({ method: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], url: '/api/*', handler });
}
