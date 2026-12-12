import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AccessClaims } from '@ft/contracts';
import { can, type Action } from '@ft/domain';
import { ForbiddenError, UnauthenticatedError } from './errors';
import type { TokenVerifier } from './tokens';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AccessClaims;
  }
}

/** The bearer token from the Authorization header, if it is present and of a sane length. */
export function bearerToken(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return undefined;
  const t = h.slice(7).trim();
  return t.length > 0 && t.length < 4096 ? t : undefined;
}

/** Attaches req.user when a valid token is present; never fails the request. */
export function optionalAuth(verify: TokenVerifier) {
  return async (req: FastifyRequest): Promise<void> => {
    const t = bearerToken(req);
    if (!t) return;
    try {
      req.user = await verify(t);
    } catch {
      req.user = undefined;
    }
  };
}

/** Rejects the request with 401 unless it carries a valid access token. */
export function requireAuth(verify: TokenVerifier) {
  return async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const t = bearerToken(req);
    if (!t) throw new UnauthenticatedError();
    try {
      req.user = await verify(t);
    } catch {
      throw new UnauthenticatedError('Your session has expired, please sign in again');
    }
  };
}

/** Use after requireAuth: rejects with 403 unless the role may perform the action. */
export function requirePermission(action: Action) {
  return async (req: FastifyRequest): Promise<void> => {
    if (!req.user) throw new UnauthenticatedError();
    if (!can(req.user.role, action)) throw new ForbiddenError();
  };
}

export function currentUser(req: FastifyRequest): AccessClaims {
  if (!req.user) throw new UnauthenticatedError();
  return req.user;
}
