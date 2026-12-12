import type { FastifyInstance, FastifyReply, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import {
  IndianMobile,
  PhoneVerificationConfirm,
  PhoneVerificationRequest,
  type PhoneVerificationChallengeDto,
} from '@ft/contracts';
import { currentUser, NotFoundError } from '@ft/platform';
import {
  PhoneCodeRateLimitError,
  type PhoneVerificationService,
} from '../services/phone-verification';
import type { DevSmsOutbox } from '../services/sms';

/** Self-service phone verification (F6). The account is always the token's `sub`. */
export function phoneRoutes(
  app: FastifyInstance,
  deps: { phone: PhoneVerificationService; authenticate: preHandlerHookHandler },
): void {
  const preHandler = deps.authenticate;

  /** 202 with the challenge; a cooldown refusal also gets a Retry-After header. */
  async function sending(
    reply: FastifyReply,
    send: () => Promise<PhoneVerificationChallengeDto>,
  ): Promise<FastifyReply> {
    try {
      return reply.code(202).send(await send());
    } catch (err) {
      const retry = (err as PhoneCodeRateLimitError).details as { retryAfterSeconds?: number };
      if (err instanceof PhoneCodeRateLimitError && retry?.retryAfterSeconds) {
        reply.header('retry-after', String(retry.retryAfterSeconds));
      }
      throw err;
    }
  }

  // req.ip is the gateway's x-forwarded-for client only when TRUST_PROXY is on.
  app.post('/me/phone/verification', { preHandler }, async (req, reply) => {
    const input = PhoneVerificationRequest.parse(req.body);
    return sending(reply, () =>
      deps.phone.request(currentUser(req).sub, input, { clientIp: req.ip }),
    );
  });

  app.post('/me/phone/verification/resend', { preHandler }, async (req, reply) =>
    sending(reply, () => deps.phone.resend(currentUser(req).sub, { clientIp: req.ip })),
  );

  app.get('/me/phone/verification', { preHandler }, async (req) => {
    const pending = await deps.phone.pending(currentUser(req).sub);
    if (!pending) throw new NotFoundError('No verification code is pending');
    return pending;
  });

  app.post('/me/phone/verification/confirm', { preHandler }, async (req) =>
    deps.phone.confirm(currentUser(req).sub, PhoneVerificationConfirm.parse(req.body)),
  );
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const DevOutboxQuery = z.object({ phone: IndianMobile });

/**
 * DEVELOPMENT AND TEST ONLY: the last code the log-only SMS adapter "sent" to a number, so local
 * scripts (seed, Playwright E2E, system test) can finish the real flow. Safe because:
 * - main.ts registers it only when NODE_ENV is not production (the outbox does not exist there);
 * - it answers only TCP connections from this machine (the socket address, not req.ip, which
 *   X-Forwarded-For could set when TRUST_PROXY is on), so other hosts get 404 even in dev;
 * - the gateway route table has no /dev path, so it is never public.
 */
export function devSmsOutboxRoutes(app: FastifyInstance, deps: { outbox: DevSmsOutbox }): void {
  app.get('/dev/sms-outbox/latest', async (req, reply) => {
    if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) throw new NotFoundError('Route not found');
    const { phone } = DevOutboxQuery.parse(req.query);
    const latest = deps.outbox.latest(phone);
    if (!latest) throw new NotFoundError('No code was sent to this number');
    reply.header('cache-control', 'no-store');
    return latest;
  });
}
