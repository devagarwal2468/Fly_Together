import { createHash, randomBytes } from 'node:crypto';

/** Opaque refresh token: 32 random bytes, base64url (43 chars). */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only this digest is stored; a database leak does not yield usable tokens. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
