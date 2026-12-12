import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { FeaturedGroupsQuery, SearchGroupsQuery } from '@ft/contracts';
import { optionalAuth, type TokenVerifier } from '@ft/platform';
import type { Services } from '../services';
import { actorOf, IdParams } from './http';

export function publicRoutes(
  services: Services,
  verifier: TokenVerifier,
  refuseErased: preHandlerAsyncHookHandler,
) {
  return async (app: FastifyInstance) => {
    app.addHook('preHandler', optionalAuth(verifier));
    app.addHook('preHandler', refuseErased);

    app.get('/groups/search', async (req) => {
      const raw = req.query as Record<string, unknown>;
      const q = SearchGroupsQuery.parse(raw);
      const groups = await services.groups.search(
        { ...q, toleranceDays: raw.toleranceDays === undefined ? undefined : q.toleranceDays },
        actorOf(req),
      );
      return { groups };
    });

    app.get('/groups/featured', async (req) => {
      const { limit } = FeaturedGroupsQuery.parse(req.query);
      return { groups: await services.groups.featured(limit, actorOf(req)) };
    });

    app.get('/groups/:id', async (req) => {
      const { id } = IdParams.parse(req.params);
      return services.groups.getGroup(id, actorOf(req));
    });

    app.get('/groups/:id/members', async (req) => {
      const { id } = IdParams.parse(req.params);
      return services.groups.members(id, actorOf(req));
    });
  };
}
