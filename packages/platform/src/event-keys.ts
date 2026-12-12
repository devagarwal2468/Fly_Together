/**
 * Per-producer Ed25519 event keys (security review F9).
 *
 * Each producer signs its events with its own Ed25519 private key (`EVENT_SIGNING_KEY`, PKCS8).
 * A consumer holds only the public keys (SPKI) of the producers it accepts events from
 * (`EVENT_VERIFY_KEYS`) and accepts an event only if the public key of the source the event claims
 * verifies it. A consumer therefore holds nothing that can sign: even with every public key in
 * hand it cannot forge an event that another consumer accepts.
 *
 * Encoding (both accepted wherever a key is read):
 * - base64 of the DER bytes: one line, no commas or colons, so it fits a `.env` file and the
 *   `source:key` list. It is the body line of the PEM (`openssl pkey -pubout | sed -n 2p`).
 * - PEM, with real newlines or with `\n` escapes (as JWT_PRIVATE_KEY).
 *
 * `EVENT_VERIFY_KEYS=identity:<public key>,groups:<public key>`. A source may be listed twice
 * (old and new key) while a key is rotated.
 */

import { createHash, createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { z } from 'zod';

/** Public verify keys by producer name (the event envelope's `source`). */
export type EventVerifyKeys = Readonly<Record<string, readonly KeyObject[]>>;

/** Old + new key during a rotation. */
export const MAX_KEYS_PER_SOURCE = 2;
const SOURCE_NAME = /^[a-z][a-z0-9-]{0,39}$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})+(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const GENERATE_HINT = 'openssl genpkey -algorithm ed25519; see .env.example';

/** Values published in the repository or meant for local development only. */
export function isPlaceholderSecret(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v.startsWith('change-me') || v.startsWith('dev-only');
}

type Decoded = { key: KeyObject } | { error: string };

/** Decodes one key. Errors describe the problem and never repeat the value. */
function decodeKey(text: string, kind: 'public' | 'private'): Decoded {
  const value = text.replace(/\\n/g, '\n').trim();
  const expected =
    kind === 'public'
      ? 'must be an Ed25519 public key (SPKI, base64 DER or PEM)'
      : 'must be an Ed25519 private key (PKCS8, base64 DER or PEM)';
  if (isPlaceholderSecret(value)) {
    return { error: `is a placeholder; generate a key pair (${GENERATE_HINT})` };
  }
  let key: KeyObject;
  try {
    if (value.startsWith('-----BEGIN ')) {
      // createPublicKey also accepts a private PEM (it derives the public half): refuse that, a
      // consumer must never be handed a key that can sign.
      const label = kind === 'public' ? 'PUBLIC KEY' : 'PRIVATE KEY';
      if (!value.startsWith(`-----BEGIN ${label}-----`)) {
        const isPrivate = kind === 'public' && /^-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value);
        return { error: isPrivate ? `${expected}, not a private key` : expected };
      }
      key =
        kind === 'public'
          ? createPublicKey({ key: value, format: 'pem' })
          : createPrivateKey({ key: value, format: 'pem' });
    } else if (BASE64.test(value)) {
      const der = Buffer.from(value, 'base64');
      key =
        kind === 'public'
          ? createPublicKey({ key: der, format: 'der', type: 'spki' })
          : createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
    } else {
      return { error: expected };
    }
  } catch {
    if (kind === 'public' && looksLikePrivateKey(value)) {
      return { error: `${expected}, not a private key` };
    }
    return { error: expected };
  }
  if (key.asymmetricKeyType !== 'ed25519' || key.type !== kind) return { error: expected };
  return { key };
}

function looksLikePrivateKey(value: string): boolean {
  if (!BASE64.test(value)) return false;
  try {
    createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' });
    return true;
  } catch {
    return false;
  }
}

/** Parses one producer's private key (EVENT_SIGNING_KEY). */
export function parseEventSigningKey(text: string): Decoded {
  return decodeKey(text, 'private');
}

/** The one-line form: base64 of the PKCS8 (private) or SPKI (public) DER. */
export function encodeEventKey(key: KeyObject): string {
  const der =
    key.type === 'private'
      ? key.export({ type: 'pkcs8', format: 'der' })
      : key.export({ type: 'spki', format: 'der' });
  return der.toString('base64');
}

function publicHalf(key: KeyObject): KeyObject {
  return key.type === 'private' ? createPublicKey(key) : key;
}

/**
 * Short, public identifier of a key pair (SHA-256 of the SPKI DER, first 16 hex). The same for
 * the private key and its public half, so logs show which key a producer signs with and which
 * keys a consumer accepts, without printing either.
 */
export function eventKeyFingerprint(key: KeyObject): string {
  const spki = publicHalf(key).export({ type: 'spki', format: 'der' });
  return `sha256:${createHash('sha256').update(spki).digest('hex').slice(0, 16)}`;
}

/** Fingerprints of every verify key, by source (for a start-up log line). */
export function eventVerifyKeyFingerprints(keys: EventVerifyKeys): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(keys).map(([source, list]) => [source, list.map(eventKeyFingerprint)]),
  );
}

/** Parses `source:publicKey,...`. Errors never repeat key material. */
export function parseEventVerifyKeys(raw: string): {
  keys: Record<string, KeyObject[]>;
  errors: string[];
} {
  const keys: Record<string, KeyObject[]> = {};
  const errors: string[] = [];
  const entries = raw
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  entries.forEach((entry, i) => {
    const colon = entry.indexOf(':');
    const source = colon > 0 ? entry.slice(0, colon).trim() : '';
    if (!SOURCE_NAME.test(source)) {
      errors.push(`entry ${i + 1}: expected <source>:<key> with a lower-case source name`);
      return;
    }
    const decoded = decodeKey(entry.slice(colon + 1), 'public');
    if ('error' in decoded) {
      errors.push(`${source}: ${decoded.error}`);
      return;
    }
    const list = (keys[source] ??= []);
    if (list.some((k) => k.equals(decoded.key))) {
      errors.push(`${source}: the same key is listed twice`);
      return;
    }
    if (list.length >= MAX_KEYS_PER_SOURCE) {
      errors.push(`${source}: at most ${MAX_KEYS_PER_SOURCE} keys per source (old and new)`);
      return;
    }
    list.push(decoded.key);
  });
  return { keys, errors };
}

/** Env schema for EVENT_VERIFY_KEYS: parsed into public KeyObjects, every bad entry reported. */
export const eventVerifyKeysEnv = z
  .string()
  .default('')
  .transform((raw, ctx) => {
    const { keys, errors } = parseEventVerifyKeys(raw);
    for (const message of errors) ctx.addIssue({ code: 'custom', message });
    return keys as EventVerifyKeys;
  });

/** Env schema for EVENT_SIGNING_KEY: empty means "not set"; anything else must be a valid key. */
export const eventSigningKeyEnv = z
  .string()
  .optional()
  .transform((raw, ctx): KeyObject | undefined => {
    if (raw === undefined || raw.trim() === '') return undefined;
    const decoded = parseEventSigningKey(raw);
    if ('error' in decoded) {
      ctx.addIssue({ code: 'custom', message: decoded.error });
      return undefined;
    }
    return decoded.key;
  });

export interface EventKeyIssue {
  path: 'EVENT_SIGNING_KEY' | 'EVENT_VERIFY_KEYS';
  message: string;
}

/**
 * Checks the service can make on its own.
 * - A producer (`signing` given) needs its private key in production, and anywhere it delivers
 *   events (EVENT_SUBSCRIBERS set).
 * - Production only: a public key for every producer it consumes, no public key listed for two
 *   producers, and its own private key's public half not listed as another producer's key.
 * Placeholders and malformed keys are refused while parsing, in every environment. (Whether two
 * *services* were given the same key pair elsewhere cannot be seen from here.)
 */
export function eventKeyIssues(o: {
  nodeEnv: string;
  signing?: { key: KeyObject | undefined; delivers: boolean } | undefined;
  verifyKeys: EventVerifyKeys;
  requiredSources: readonly string[];
}): EventKeyIssue[] {
  const production = o.nodeEnv === 'production';
  const issues: EventKeyIssue[] = [];
  if (o.signing && !o.signing.key && (production || o.signing.delivers)) {
    issues.push({
      path: 'EVENT_SIGNING_KEY',
      message: production
        ? 'required in production (this service produces events)'
        : 'required when EVENT_SUBSCRIBERS is set',
    });
  }
  if (!production) return issues;
  const missing = o.requiredSources.filter((s) => !o.verifyKeys[s]?.length);
  if (missing.length > 0) {
    issues.push({
      path: 'EVENT_VERIFY_KEYS',
      message: `required in production: a public key for ${missing.join(', ')}`,
    });
  }
  const own = o.signing?.key ? publicHalf(o.signing.key) : undefined;
  const seen: Array<{ source: string; key: KeyObject }> = [];
  for (const [source, keys] of Object.entries(o.verifyKeys)) {
    for (const key of keys) {
      const other = seen.find((s) => s.source !== source && s.key.equals(key));
      if (other) {
        issues.push({
          path: 'EVENT_VERIFY_KEYS',
          message: `${other.source} and ${source} share a key; every producer needs its own`,
        });
      }
      seen.push({ source, key });
      if (own?.equals(key)) {
        issues.push({
          path: 'EVENT_SIGNING_KEY',
          message: `its public half is listed as the key of ${source}; every producer needs its own`,
        });
      }
    }
  }
  return issues;
}
