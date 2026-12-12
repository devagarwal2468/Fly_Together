import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Uuid } from '@ft/contracts';
import type { Actor } from '../services';
import { parseIdempotencyKey, type IdempotencyService } from '../services/idempotency';

export const IdParams = z.object({ id: Uuid });

/** The verified caller as a service-layer actor (display name from the token's `name` claim). */
export function actorOf(req: FastifyRequest): Actor | undefined {
  return req.user ? { userId: req.user.sub, name: req.user.name, role: req.user.role } : undefined;
}

export function requireActor(req: FastifyRequest): Actor {
  const a = actorOf(req);
  if (!a) throw new Error('requireAuth must run before this handler');
  return a;
}

/** Runs a mutating handler under the Idempotency-Key protocol and writes the reply. */
export async function idempotent(
  idem: IdempotencyService,
  req: FastifyRequest,
  reply: FastifyReply,
  statusCode: number,
  run: () => Promise<unknown>,
): Promise<FastifyReply> {
  const key = parseIdempotencyKey(req.headers['idempotency-key']);
  const route = `${req.method} ${req.url.split('?')[0]}`;
  const result = await idem.execute(
    requireActor(req).userId,
    key,
    route,
    req.body ?? null,
    async () => ({
      statusCode,
      // Store exactly what the client receives (dates already ISO strings).
      body: JSON.parse(JSON.stringify(await run())) as unknown,
    }),
  );
  if (result.replayed) reply.header('idempotent-replayed', 'true');
  return reply.code(result.statusCode).send(result.body);
}
