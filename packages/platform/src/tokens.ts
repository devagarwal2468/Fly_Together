import {
  SignJWT,
  jwtVerify,
  createRemoteJWKSet,
  type JWTPayload,
  type CryptoKey,
  type KeyObject,
} from 'jose';
import { z } from 'zod';
import type { AccessClaims } from '@ft/contracts';

export const TOKEN_ISSUER = 'flytogether-identity';
export const TOKEN_AUDIENCE = 'flytogether-api';
const ALGORITHMS = ['EdDSA'];

type SigningKey = CryptoKey | KeyObject;

const ClaimsSchema = z.object({
  sub: z.string().min(1),
  role: z.enum(['USER', 'ADMIN']),
  name: z.string(),
});

export interface TokenIssuer {
  issue(claims: AccessClaims): Promise<{ token: string; expiresAt: Date }>;
}

export function createTokenIssuer(opts: {
  privateKey: SigningKey;
  kid: string;
  ttlSeconds: number;
  now?: () => Date;
}): TokenIssuer {
  return {
    async issue(claims) {
      const now = opts.now?.() ?? new Date();
      const iat = Math.floor(now.getTime() / 1000);
      const exp = iat + opts.ttlSeconds;
      const token = await new SignJWT({ role: claims.role, name: claims.name })
        .setProtectedHeader({ alg: 'EdDSA', kid: opts.kid, typ: 'at+jwt' })
        .setSubject(claims.sub)
        .setIssuer(TOKEN_ISSUER)
        .setAudience(TOKEN_AUDIENCE)
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(opts.privateKey);
      return { token, expiresAt: new Date(exp * 1000) };
    },
  };
}

export type TokenVerifier = (token: string) => Promise<AccessClaims>;

function toClaims(payload: JWTPayload): AccessClaims {
  return ClaimsSchema.parse(payload);
}

/** Verifies with a known public key (tests, or the identity service itself). */
export function createLocalVerifier(publicKey: SigningKey): TokenVerifier {
  return async (token) => {
    const { payload } = await jwtVerify(token, publicKey, {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      algorithms: ALGORITHMS,
      clockTolerance: 5,
    });
    return toClaims(payload);
  };
}

/** Verifies against the identity service's JWKS endpoint (cached, refreshed on unknown kid). */
export function createJwksVerifier(jwksUrl: string): TokenVerifier {
  const jwks = createRemoteJWKSet(new URL(jwksUrl), {
    cooldownDuration: 30_000,
    cacheMaxAge: 10 * 60_000,
  });
  return async (token) => {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      algorithms: ALGORITHMS,
      clockTolerance: 5,
    });
    return toClaims(payload);
  };
}
