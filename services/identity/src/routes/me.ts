import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import { ConsentPurpose, EraseAccountInput, UpdateProfileInput } from '@ft/contracts';
import { currentUser } from '@ft/platform';
import type { AccountService } from '../services/account-service';

const PurposeParams = z.object({ purpose: ConsentPurpose });

/** Self-service routes. The subject is always the token's `sub`, never a request parameter. */
export function meRoutes(
  app: FastifyInstance,
  deps: {
    account: AccountService;
    authenticate: preHandlerHookHandler;
    /** Keyed hash of the client IP, recorded with a consent given again (as at registration). */
    hashIp: (ip: string) => string | null;
  },
): void {
  const preHandler = deps.authenticate;

  app.get('/me', { preHandler }, async (req) => deps.account.getProfile(currentUser(req).sub));

  app.patch('/me', { preHandler }, async (req) =>
    deps.account.updateProfile(currentUser(req).sub, UpdateProfileInput.parse(req.body)),
  );

  app.delete('/me', { preHandler }, async (req, reply) => {
    const { password } = EraseAccountInput.parse(req.body ?? {});
    await deps.account.erase(currentUser(req).sub, password, { clientIp: req.ip });
    return reply.code(202).send({ status: 'accepted' });
  });

  app.get('/me/consents', { preHandler }, async (req) =>
    deps.account.listConsents(currentUser(req).sub),
  );

  app.post('/me/consents/:purpose/withdraw', { preHandler }, async (req) => {
    const { purpose } = PurposeParams.parse(req.params);
    return deps.account.withdrawConsent(currentUser(req).sub, purpose);
  });

  // F8d: give a withdrawn consent again. 201 with the new record, 200 when already active.
  app.post('/me/consents/:purpose/grant', { preHandler }, async (req, reply) => {
    const { purpose } = PurposeParams.parse(req.params);
    const r = await deps.account.grantConsent(currentUser(req).sub, purpose, {
      ipHash: deps.hashIp(req.ip),
    });
    return reply.code(r.created ? 201 : 200).send(r.consent);
  });
}
