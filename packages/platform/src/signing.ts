import { sign, verify, type KeyObject } from 'node:crypto';

const MAX_SKEW_MS = 5 * 60_000;

/**
 * Domain separation for event signatures (security review F9). The signed message is
 * `EVENT_SIGNATURE_CONTEXT + t + "\n" + body`:
 * - The fixed prefix names the purpose and the format version, so a signature the same key made
 *   for anything else (an access token's JWS input is base64url text and a dot, never a space or
 *   newline; a future v3 event format) can never verify as an event, and vice versa.
 * - `t` is digits only and ends at the first newline, so (t, body) is read back unambiguously.
 */
export const EVENT_SIGNATURE_CONTEXT = 'FlyTogether event signature v2\n';
const HEADER = /^t=(\d{1,16}),v2=([A-Za-z0-9_-]{86})$/;

function signedMessage(t: number, body: string): Buffer {
  return Buffer.from(`${EVENT_SIGNATURE_CONTEXT}${t}\n${body}`, 'utf8');
}

function isEd25519(key: KeyObject, type: 'public' | 'private'): boolean {
  return key.asymmetricKeyType === 'ed25519' && (type === 'public' || key.type === 'private');
}

/**
 * Signature header: `t=<unix ms>,v2=<base64url Ed25519 signature>` made with the producer's
 * private key. Only that producer can make it; consumers check it with the public key.
 */
export function signPayload(privateKey: KeyObject, body: string, now: Date = new Date()): string {
  if (!isEd25519(privateKey, 'private')) {
    throw new TypeError('Event signing needs an Ed25519 private key');
  }
  const t = now.getTime();
  const signature = sign(null, signedMessage(t, body), privateKey).toString('base64url');
  return `t=${t},v2=${signature}`;
}

/**
 * True when `header` is a v2 signature of `body` by the holder of `publicKey`'s private half,
 * made within 5 minutes of `now`. The old HMAC `v1` header is not accepted.
 */
export function verifySignature(
  publicKey: KeyObject,
  body: string,
  header: string | undefined,
  now: Date = new Date(),
): boolean {
  if (!header || !isEd25519(publicKey, 'public')) return false;
  const m = HEADER.exec(header);
  if (!m) return false;
  const t = Number(m[1]);
  if (Math.abs(now.getTime() - t) > MAX_SKEW_MS) return false;
  try {
    return verify(null, signedMessage(t, body), publicKey, Buffer.from(m[2]!, 'base64url'));
  } catch {
    return false;
  }
}
