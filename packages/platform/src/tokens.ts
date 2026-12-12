import {
  SignJWT,
  jwtVerify,
  createRemoteJWKSet,
  type JWTPayload,
  type JWTVerifyGetKey,
  type JWTVerifyOptions,
  type CryptoKey,
  type KeyObject,
} from 'jose';
import { z } from 'zod';
import type { AccessClaims } from '@ft/contracts';

export const TOKEN_ISSUER = 'flytogether-identity';
export const TOKEN_AUDIENCE = 'flytogether-api';
const ALGORITHMS = ['EdDSA'];
/**
 * Claims every access token must carry. jose only checks `exp`/`iat` when present, so without
 * this a token signed with the real key but without `exp` would never expire.
 */
export const REQUIRED_CLAIMS = ['exp', 'iat', 'sub', 'iss', 'aud'];
/** RFC 9068 access-token media type; pinned so other JWTs (e.g. ID tokens) cannot be replayed as access tokens. */
export const ACCESS_TOKEN_TYP = 'at+jwt';

type SigningKey = CryptoKey | KeyObject;

const ClaimsSchema = z.object({
  sub: z.string().min(1),
  role: z.enum(['USER', 'ADMIN']),
  name: z.string(),
  /** Phone verified (F6); optional so tokens issued before it existed still verify (as false). */
  pv: z.boolean().optional(),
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
      const token = await new SignJWT({
        role: claims.role,
        name: claims.name,
        ...(claims.pv !== undefined ? { pv: claims.pv } : {}),
      })
        .setProtectedHeader({ alg: 'EdDSA', kid: opts.kid, typ: ACCESS_TOKEN_TYP })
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

/** Shared by both verifiers so their checks cannot drift apart. */
const VERIFY_OPTIONS = {
  issuer: TOKEN_ISSUER,
  audience: TOKEN_AUDIENCE,
  algorithms: ALGORITHMS,
  typ: ACCESS_TOKEN_TYP,
  requiredClaims: REQUIRED_CLAIMS,
  clockTolerance: 5,
} as const satisfies JWTVerifyOptions;

function toClaims(payload: JWTPayload): AccessClaims {
  return ClaimsSchema.parse(payload);
}

/** Verifies with a known public key (tests, or the identity service itself). */
export function createLocalVerifier(publicKey: SigningKey): TokenVerifier {
  return async (token) => {
    const { payload } = await jwtVerify(token, publicKey, VERIFY_OPTIONS);
    return toClaims(payload);
  };
}

/**
 * Verifies against the identity service's JWKS endpoint (cached, refreshed on unknown kid).
 * A key-set function (e.g. jose's createLocalJWKSet) can be passed instead of a URL.
 */
export function createJwksVerifier(jwksUrl: string | JWTVerifyGetKey): TokenVerifier {
  const jwks =
    typeof jwksUrl === 'string'
      ? createRemoteJWKSet(new URL(jwksUrl), {
          cooldownDuration: 30_000,
          cacheMaxAge: 10 * 60_000,
        })
      : jwksUrl;
  return async (token) => {
    const { payload } = await jwtVerify(token, jwks, VERIFY_OPTIONS);
    return toClaims(payload);
  };
}
