import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Uuid } from '@ft/contracts';
import { UnauthenticatedError } from '@ft/platform';
import type { ErasedUserRepository } from '../repositories/types';
import type { Actor } from '../services';
import { parseIdempotencyKey, type IdempotencyService } from '../services/idempotency';

export const IdParams = z.object({ id: Uuid });

/**
 * The verified caller as a service-layer actor (display name from the token's `name` claim).
 * A token without `pv` (issued before the claim existed) counts as not phone-verified.
 */
export function actorOf(req: FastifyRequest): Actor | undefined {
  return req.user
    ? {
        userId: req.user.sub,
        name: req.user.name,
        role: req.user.role,
        phoneVerified: req.user.pv === true,
      }
    : undefined;
}

/**
 * preHandler, registered after requireAuth/optionalAuth: a token whose subject was erased is
 * refused with 401, even on public routes (F8c). One primary-key lookup per authenticated request.
 */
export function refuseErasedActors(erased: ErasedUserRepository) {
  return async (req: FastifyRequest): Promise<void> => {
    if (req.user && (await erased.isErased(req.user.sub))) {
      throw new UnauthenticatedError('This account has been deleted');
    }
  };
}

export function requireActor(req: FastifyRequest): Actor {
  const a = actorOf(req);
  if (!a) throw new Error('requireAuth must run before this handler');
  return a;
}

/**
 * Runs a mutating handler under the Idempotency-Key protocol and writes the reply. The request
 * hash covers `input`, the parsed and validated body (defaults applied, unknown keys dropped,
 * strings normalised), so two bodies that mean the same thing are the same request.
 */
export async function idempotent(
  idem: IdempotencyService,
  req: FastifyRequest,
  reply: FastifyReply,
  statusCode: number,
  input: unknown,
  run: () => Promise<unknown>,
): Promise<FastifyReply> {
  const key = parseIdempotencyKey(req.headers['idempotency-key']);
  const route = `${req.method} ${req.url.split('?')[0]}`;
  const result = await idem.execute(
    requireActor(req).userId,
    key,
    route,
    input ?? null,
    async () => ({
      statusCode,
      // Store exactly what the client receives (dates already ISO strings).
      body: JSON.parse(JSON.stringify(await run())) as unknown,
    }),
  );
  if (result.replayed) reply.header('idempotent-replayed', 'true');
  return reply.code(result.statusCode).send(result.body);
}
