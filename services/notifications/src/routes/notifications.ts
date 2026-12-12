import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ListNotificationsQuery, Uuid } from '@ft/contracts';
import { currentUser, requireAuth, type TokenVerifier } from '@ft/platform';
import type { NotificationService } from '../services/notification-service';

const IdParams = z.object({ id: Uuid });

/** Inbox endpoints. Every query is scoped to the token's subject (object-level authorization). */
export function notificationRoutes(
  app: FastifyInstance,
  deps: { service: NotificationService; verifyToken: TokenVerifier },
): void {
  const auth = { onRequest: requireAuth(deps.verifyToken) };

  app.get('/notifications', auth, async (req) => {
    const q = ListNotificationsQuery.parse(req.query);
    return deps.service.list(currentUser(req).sub, q);
  });

  // Registered before /:id/read so "read-all" is never treated as an id.
  app.post('/notifications/read-all', auth, async (req) =>
    deps.service.markAllRead(currentUser(req).sub),
  );

  app.post('/notifications/:id/read', auth, async (req) => {
    const { id } = IdParams.parse(req.params);
    return deps.service.markRead(currentUser(req).sub, id);
  });
}
