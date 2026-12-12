import { createHmac, hkdfSync } from 'node:crypto';

/**
 * Keyed hash of a client IP for consent evidence. A plain hash of an IPv4 address is reversible
 * by enumerating 2^32 values, so it is an HMAC with a key derived (HKDF) from a service secret.
 */
export function createIpHasher(secret: string): (ip: string) => string | null {
  const key = Buffer.from(hkdfSync('sha256', secret, 'ft-identity', 'consent-ip-hash', 32));
  return (ip) => (ip ? createHmac('sha256', key).update(ip).digest('hex') : null);
}
