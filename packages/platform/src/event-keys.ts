/**
 * Per-producer event keys (security review F9).
 *
 * Each producer signs its events with its own HMAC key (`EVENT_SIGNING_SECRET`). A consumer holds
 * the key of every producer it accepts events from (`EVENT_VERIFY_KEYS`) and verifies an event
 * only with the key of the source the event claims. A leaked producer key therefore cannot be
 * used to forge another producer's events.
 *
 * Format: `EVENT_VERIFY_KEYS=identity:<secret>,groups:<secret>`. A source may be listed twice
 * (old and new key) while a key is rotated. Secrets must not contain commas; colons are fine
 * (only the first colon separates the source).
 */

import { z } from 'zod';

/** Verify keys by producer name (the event envelope's `source`). */
export type EventVerifyKeys = Readonly<Record<string, readonly string[]>>;

export const MIN_EVENT_KEY_LENGTH = 32;
/** Old + new key during a rotation. */
export const MAX_KEYS_PER_SOURCE = 2;
const SOURCE_NAME = /^[a-z][a-z0-9-]{0,39}$/;

/** Parses `source:secret,...`. Errors never repeat the secret. */
export function parseEventVerifyKeys(raw: string): {
  keys: Record<string, string[]>;
  errors: string[];
} {
  const keys: Record<string, string[]> = {};
  const errors: string[] = [];
  const entries = raw
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  entries.forEach((entry, i) => {
    const colon = entry.indexOf(':');
    const source = colon > 0 ? entry.slice(0, colon).trim() : '';
    const secret = colon > 0 ? entry.slice(colon + 1).trim() : '';
    if (!SOURCE_NAME.test(source)) {
      errors.push(`entry ${i + 1}: expected <source>:<secret> with a lower-case source name`);
      return;
    }
    if (secret.length < MIN_EVENT_KEY_LENGTH) {
      errors.push(`${source}: key must be at least ${MIN_EVENT_KEY_LENGTH} characters`);
      return;
    }
    const list = (keys[source] ??= []);
    if (list.includes(secret)) {
      errors.push(`${source}: the same key is listed twice`);
      return;
    }
    if (list.length >= MAX_KEYS_PER_SOURCE) {
      errors.push(`${source}: at most ${MAX_KEYS_PER_SOURCE} keys per source (old and new)`);
      return;
    }
    list.push(secret);
  });
  return { keys, errors };
}

/** Env schema for EVENT_VERIFY_KEYS: parsed into a map, every malformed entry reported. */
export const eventVerifyKeysEnv = z
  .string()
  .default('')
  .transform((raw, ctx) => {
    const { keys, errors } = parseEventVerifyKeys(raw);
    for (const message of errors) ctx.addIssue({ code: 'custom', message });
    return keys;
  });

/** Values published in the repository or meant for local development only. */
export function isPlaceholderSecret(value: string): boolean {
  const v = value.trim().toLowerCase();
  return v.startsWith('change-me') || v.startsWith('dev-only');
}

/**
 * The verify keys a consumer uses. Outside production, a service started the old way (only
 * EVENT_SIGNING_SECRET, shared by every service) keeps working: that one secret is used for every
 * source it consumes (`legacy: true`, callers log a warning). Production never falls back.
 */
export function resolveEventVerifyKeys(o: {
  nodeEnv: string;
  keys: Record<string, string[]>;
  legacySecret: string | undefined;
  sources: readonly string[];
}): { keys: Record<string, string[]>; legacy: boolean } {
  if (Object.keys(o.keys).length > 0) return { keys: o.keys, legacy: false };
  if (o.nodeEnv === 'production' || !o.legacySecret) return { keys: {}, legacy: false };
  const secret = o.legacySecret;
  return { keys: Object.fromEntries(o.sources.map((s) => [s, [secret]])), legacy: true };
}

export interface EventKeyIssue {
  path: 'EVENT_SIGNING_SECRET' | 'EVENT_VERIFY_KEYS';
  message: string;
}

/**
 * Production checks the service can make on its own: a key for every producer it consumes, no
 * published placeholder, no key shared by two producers, and its own signing key not reused as
 * another producer's key. (Whether two *services* share a key elsewhere cannot be seen from here.)
 */
export function eventKeyIssues(o: {
  nodeEnv: string;
  signingSecret: string | undefined;
  verifyKeys: Record<string, readonly string[]>;
  requiredSources: readonly string[];
}): EventKeyIssue[] {
  if (o.nodeEnv !== 'production') return [];
  const issues: EventKeyIssue[] = [];
  const missing = o.requiredSources.filter((s) => !o.verifyKeys[s]?.length);
  if (missing.length > 0) {
    issues.push({
      path: 'EVENT_VERIFY_KEYS',
      message: `required in production: a key for ${missing.join(', ')}`,
    });
  }
  if (o.signingSecret !== undefined && isPlaceholderSecret(o.signingSecret)) {
    issues.push({
      path: 'EVENT_SIGNING_SECRET',
      message: 'a placeholder or development value is not allowed in production',
    });
  }
  const owner = new Map<string, string>();
  for (const [source, keys] of Object.entries(o.verifyKeys)) {
    for (const key of keys) {
      if (isPlaceholderSecret(key)) {
        issues.push({
          path: 'EVENT_VERIFY_KEYS',
          message: `${source}: a placeholder or development value is not allowed in production`,
        });
      }
      const other = owner.get(key);
      if (other !== undefined && other !== source) {
        issues.push({
          path: 'EVENT_VERIFY_KEYS',
          message: `${other} and ${source} share a key; every producer needs its own`,
        });
      }
      owner.set(key, source);
      if (o.signingSecret !== undefined && key === o.signingSecret) {
        issues.push({
          path: 'EVENT_SIGNING_SECRET',
          message: `must differ from the key of ${source}; every producer needs its own`,
        });
      }
    }
  }
  return issues;
}
