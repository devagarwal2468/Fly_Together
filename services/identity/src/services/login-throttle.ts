import { createHmac, hkdfSync, randomBytes } from 'node:crypto';

/** A fixed-window limit: maxAttempts failures per windowMs, then refused for lockMs. */
export interface ThrottleRule {
  maxAttempts: number;
  windowMs: number;
  lockMs: number;
}

/**
 * Sign-in throttling (F1, F3).
 * - perClient: the soft lock on (email, client IP). Stops one source from guessing, without
 *   letting that source lock the owner out from elsewhere.
 * - perEmail: a much higher limit on the email across all clients, against distributed guessing.
 * Both apply to unknown emails exactly as to registered ones, so they reveal nothing.
 */
export interface LoginThrottlePolicy {
  perClient: ThrottleRule;
  perEmail: ThrottleRule;
}

const MINUTE = 60_000;
export const DEFAULT_LOGIN_THROTTLE: LoginThrottlePolicy = {
  perClient: { maxAttempts: 5, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE },
  perEmail: { maxAttempts: 50, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE },
};

export interface ThrottleKeys {
  perClient: string;
  perEmail: string;
}

/**
 * Derives the throttle row keys: HMAC-SHA256 with a key derived (HKDF) from a service secret, so
 * the table holds no email or IP and its keys cannot be matched against a list of emails.
 * Every replica must use the same secret. Without one, a random per-process key is used (tests).
 */
export function createThrottleKeys(
  secret?: string,
): (email: string, clientIp: string) => ThrottleKeys {
  const key = Buffer.from(
    hkdfSync('sha256', secret ?? randomBytes(32), 'ft-identity', 'login-throttle', 32),
  );
  const mac = (...parts: string[]) =>
    createHmac('sha256', key).update(parts.join('\u0000')).digest('hex');
  return (email, clientIp) => ({
    perClient: mac('client', email, clientIp),
    perEmail: mac('email', email),
  });
}
