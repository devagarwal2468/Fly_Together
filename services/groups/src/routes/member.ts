import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { CreateGroupInput, JoinGroupInput, RespondToQuoteInput } from '@ft/contracts';
import { requireAuth, requirePermission, type TokenVerifier } from '@ft/platform';
import type { Services } from '../services';
import type { IdempotencyService } from '../services/idempotency';
import { idempotent, IdParams, requireActor } from './http';

export function memberRoutes(
  services: Services,
  verifier: TokenVerifier,
  idem: IdempotencyService,
  refuseErased: preHandlerAsyncHookHandler,
) {
  return async (app: FastifyInstance) => {
    app.addHook('preHandler', requireAuth(verifier));
    app.addHook('preHandler', refuseErased);

    app.post('/groups', { preHandler: requirePermission('group:create') }, async (req, reply) => {
      const input = CreateGroupInput.parse(req.body);
      return idempotent(idem, req, reply, 201, input, () =>
        services.groups.createGroup(input, requireActor(req)),
      );
    });

    app.post(
      '/groups/:id/join',
      { preHandler: requirePermission('group:join') },
      async (req, reply) => {
        const { id } = IdParams.parse(req.params);
        const input = JoinGroupInput.parse(req.body ?? {});
        return idempotent(idem, req, reply, 200, input, () =>
          services.membership.join(id, input, requireActor(req)),
        );
      },
    );

    app.post(
      '/groups/:id/leave',
      { preHandler: requirePermission('group:leave') },
      async (req, reply) => {
        const { id } = IdParams.parse(req.params);
        return idempotent(idem, req, reply, 200, null, () =>
          services.membership.leave(id, requireActor(req)),
        );
      },
    );

    app.post(
      '/groups/:id/quote-response',
      { preHandler: requirePermission('quote:respond') },
      async (req, reply) => {
        const { id } = IdParams.parse(req.params);
        const input = RespondToQuoteInput.parse(req.body);
        return idempotent(idem, req, reply, 200, input, () =>
          services.quotes.respond(id, input, requireActor(req)),
        );
      },
    );

    app.get('/me/groups', async (req) => ({
      groups: await services.groups.myGroups(requireActor(req)),
    }));

    app.get('/me/bookings', async (req) => ({
      bookings: await services.bookings.mine(requireActor(req)),
    }));

    app.post('/bookings/:id/cancel', async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      return idempotent(idem, req, reply, 200, null, () =>
        services.bookings.cancel(id, requireActor(req)),
      );
    });
  };
}
