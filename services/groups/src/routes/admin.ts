import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { z } from 'zod';
import {
  AdminBookingsQuery,
  CreateQuoteInput,
  ListGroupsQuery,
  UpdateBookingStatusInput,
  UpdateGroupInput,
  UpdateStatusInput,
} from '@ft/contracts';
import { requireAuth, requirePermission, type TokenVerifier } from '@ft/platform';
import type { Services } from '../services';
import type { IdempotencyService } from '../services/idempotency';
import { idempotent, IdParams, requireActor } from './http';

const StatsQuery = z.object({
  includeDemo: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export function adminRoutes(
  services: Services,
  verifier: TokenVerifier,
  idem: IdempotencyService,
  refuseErased: preHandlerAsyncHookHandler,
) {
  return async (app: FastifyInstance) => {
    app.addHook('preHandler', requireAuth(verifier));
    app.addHook('preHandler', refuseErased);
    const can = (action: Parameters<typeof requirePermission>[0]) => ({
      preHandler: requirePermission(action),
    });

    app.get('/admin/groups', can('group:update'), async (req) =>
      services.admin.listGroups(ListGroupsQuery.parse(req.query)),
    );

    app.patch('/admin/groups/:id', can('group:update'), async (req) => {
      const { id } = IdParams.parse(req.params);
      return services.admin.updateGroup(id, UpdateGroupInput.parse(req.body), requireActor(req));
    });

    app.post('/admin/groups/:id/status', can('group:update-status'), async (req) => {
      const { id } = IdParams.parse(req.params);
      return services.admin.changeStatus(id, UpdateStatusInput.parse(req.body), requireActor(req));
    });

    app.post('/admin/groups/:id/quotes', can('quote:create'), async (req, reply) => {
      const { id } = IdParams.parse(req.params);
      const input = CreateQuoteInput.parse(req.body);
      return idempotent(idem, req, reply, 201, input, () =>
        services.quotes.addQuote(id, input, requireActor(req)),
      );
    });

    app.get('/admin/groups/:id/passengers', can('passengers:view'), async (req) => {
      const { id } = IdParams.parse(req.params);
      return services.admin.passengers(id);
    });

    app.get('/admin/bookings', can('bookings:manage'), async (req) => ({
      bookings: await services.bookings.adminList(AdminBookingsQuery.parse(req.query)),
    }));

    app.patch('/admin/bookings/:id', can('bookings:manage'), async (req) => {
      const { id } = IdParams.parse(req.params);
      const { status } = UpdateBookingStatusInput.parse(req.body);
      return services.bookings.adminUpdate(id, status, requireActor(req));
    });

    app.get('/admin/stats', can('analytics:view'), async (req) =>
      services.stats.get(StatsQuery.parse(req.query)),
    );
  };
}
