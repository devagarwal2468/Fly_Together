import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { AdminUserListQuery } from '@ft/contracts';
import { requirePermission } from '@ft/platform';
import type { AdminService } from '../services/admin-service';

export function adminRoutes(
  app: FastifyInstance,
  deps: { admin: AdminService; authenticate: preHandlerHookHandler },
): void {
  const preHandler = [deps.authenticate, requirePermission('users:view')];

  app.get('/admin/users', { preHandler }, async (req) =>
    deps.admin.listUsers(AdminUserListQuery.parse(req.query)),
  );

  app.get('/admin/stats', { preHandler }, async () => deps.admin.stats());
}
