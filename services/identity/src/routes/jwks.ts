import type { FastifyInstance } from 'fastify';
import type { JWK } from 'jose';

export function jwksRoutes(app: FastifyInstance, deps: { jwks: { keys: JWK[] } }): void {
  app.get('/.well-known/jwks.json', async (_req, reply) =>
    reply.header('cache-control', 'public, max-age=300').send(deps.jwks),
  );
}
