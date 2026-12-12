import type { FastifyInstance } from 'fastify';
import {
  UpstreamUnavailableError,
  requireAuth,
  requirePermission,
  type TokenVerifier,
} from '@ft/platform';
import type { UpstreamMap } from '../services/upstreams';

/**
 * GET /api/admin/overview: the gateway verifies the token itself (ADMIN only), then reads
 * identity and groups admin stats in parallel with the caller's token. Either side failing → 503.
 */
export function overviewRoute(
  app: FastifyInstance,
  o: { upstreams: UpstreamMap; verifyToken: TokenVerifier; timeoutMs: number },
): void {
  app.get(
    '/api/admin/overview',
    { onRequest: [requireAuth(o.verifyToken), requirePermission('analytics:view')] },
    async (req) => {
      const headers = {
        authorization: req.headers.authorization ?? '',
        accept: 'application/json',
        'x-request-id': req.id,
      };
      const stats = async (base: string): Promise<unknown> => {
        const res = await fetch(`${base}/admin/stats`, {
          headers,
          signal: AbortSignal.timeout(o.timeoutMs),
        });
        if (!res.ok) throw new Error(`${base}/admin/stats responded ${res.status}`);
        return res.json();
      };
      try {
        const [users, groups] = await Promise.all([
          stats(o.upstreams.identity),
          stats(o.upstreams.groups),
        ]);
        return { users, groups };
      } catch (err) {
        req.log.warn({ err }, 'admin overview: upstream failed');
        throw new UpstreamUnavailableError();
      }
    },
  );
}
