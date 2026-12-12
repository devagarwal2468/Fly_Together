import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  encodeEventKey,
  eventKeyFingerprint,
  eventKeyIssues,
  isPlaceholderSecret,
  parseEventSigningKey,
  parseEventVerifyKeys,
} from '../src/event-keys';

const pair = () => generateKeyPairSync('ed25519');
const ID = pair();
const ID_NEXT = pair();
const GR = pair();
/** The documented one-line encoding: base64 of the DER (the body line of the PEM). */
const b64 = (k: KeyObject) => encodeEventKey(k);
const pem = (k: KeyObject) =>
  k.type === 'private'
    ? k.export({ type: 'pkcs8', format: 'pem' }).toString()
    : k.export({ type: 'spki', format: 'pem' }).toString();
const same = (a: KeyObject | undefined, b: KeyObject) => a !== undefined && a.equals(b);

describe('encodeEventKey', () => {
  it('is the base64 DER body of the PEM (one line, no commas or colons)', () => {
    const line = (k: KeyObject) => pem(k).split('\n')[1];
    expect(b64(ID.publicKey)).toBe(line(ID.publicKey));
    expect(b64(ID.privateKey)).toBe(line(ID.privateKey));
    expect(b64(ID.publicKey)).toMatch(/^[A-Za-z0-9+/]{59}=$/);
  });
});

describe('parseEventVerifyKeys (F9: public keys only, one set per producer)', () => {
  it('parses source:<base64 SPKI> pairs and keeps up to two keys per source for rotation', () => {
    const r = parseEventVerifyKeys(
      `identity:${b64(ID.publicKey)}, groups:${b64(GR.publicKey)},identity:${b64(ID_NEXT.publicKey)}`,
    );
    expect(r.errors).toEqual([]);
    expect(Object.keys(r.keys).sort()).toEqual(['groups', 'identity']);
    expect(r.keys.identity).toHaveLength(2);
    expect(same(r.keys.identity![0], ID.publicKey)).toBe(true);
    expect(same(r.keys.identity![1], ID_NEXT.publicKey)).toBe(true);
    expect(same(r.keys.groups![0], GR.publicKey)).toBe(true);
    for (const k of Object.values(r.keys).flat()) expect(k.type).toBe('public');
  });

  it('also accepts PEM, with real or escaped (\\n) newlines', () => {
    const real = parseEventVerifyKeys(`identity:${pem(ID.publicKey)}`);
    const escaped = parseEventVerifyKeys(
      `identity:${pem(ID.publicKey).replace(/\n/g, '\\n')},groups:${pem(GR.publicKey)}`,
    );
    expect(real.errors).toEqual([]);
    expect(escaped.errors).toEqual([]);
    expect(same(real.keys.identity![0], ID.publicKey)).toBe(true);
    expect(same(escaped.keys.identity![0], ID.publicKey)).toBe(true);
    expect(same(escaped.keys.groups![0], GR.publicKey)).toBe(true);
  });

  it('treats an empty value as no keys', () => {
    expect(parseEventVerifyKeys('')).toEqual({ keys: {}, errors: [] });
    expect(parseEventVerifyKeys(' , ')).toEqual({ keys: {}, errors: [] });
  });

  it('refuses a private key (PEM or DER): a consumer must never hold one', () => {
    for (const value of [b64(ID.privateKey), pem(ID.privateKey)]) {
      const r = parseEventVerifyKeys(`identity:${value}`);
      expect(r.keys).toEqual({});
      expect(r.errors).toEqual([expect.stringMatching(/identity.*public key/)]);
    }
  });

  it('refuses keys that are not Ed25519 SPKI public keys, without echoing them', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
    const x25519 = generateKeyPairSync('x25519').publicKey;
    const values = [b64(rsa), b64(x25519), pem(rsa), 'not-base64!', 'AAAA', 'x'.repeat(60)];
    const r = parseEventVerifyKeys(values.map((v) => `identity:${v}`).join(','));
    expect(r.keys).toEqual({});
    expect(r.errors).toHaveLength(values.length);
    for (const e of r.errors) expect(e).toMatch(/identity.*Ed25519/);
    const all = r.errors.join(' ');
    for (const v of values) expect(all).not.toContain(v.slice(0, 20));
  });

  it('refuses a malformed entry, a third key and the same key twice for one source', () => {
    expect(parseEventVerifyKeys(b64(ID.publicKey)).errors).toEqual([
      expect.stringMatching(/<source>:<key>/),
    ]);
    const third = pair().publicKey;
    expect(
      parseEventVerifyKeys(
        `identity:${b64(ID.publicKey)},identity:${b64(ID_NEXT.publicKey)},identity:${b64(third)}`,
      ).errors,
    ).toEqual([expect.stringMatching(/identity.*at most 2/)]);
    expect(
      parseEventVerifyKeys(`identity:${b64(ID.publicKey)},identity:${pem(ID.publicKey)}`).errors,
    ).toEqual([expect.stringMatching(/identity.*twice/)]);
  });

  it('names .env.example placeholders as placeholders', () => {
    expect(parseEventVerifyKeys('identity:change-me-identity-event-public-key').errors).toEqual([
      expect.stringMatching(/identity.*placeholder/),
    ]);
  });
});

describe('parseEventSigningKey', () => {
  it('parses a PKCS8 private key as base64 DER or PEM (escaped newlines too)', () => {
    for (const value of [
      b64(GR.privateKey),
      pem(GR.privateKey),
      pem(GR.privateKey).replace(/\n/g, '\\n'),
    ]) {
      const r = parseEventSigningKey(value);
      expect('key' in r && same(r.key, GR.privateKey), value.slice(0, 12)).toBe(true);
    }
  });

  it('refuses a public key, another algorithm, garbage and placeholders', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(parseEventSigningKey(b64(GR.publicKey))).toEqual({
      error: expect.stringMatching(/Ed25519 private key/),
    });
    expect(parseEventSigningKey(pem(rsa))).toEqual({
      error: expect.stringMatching(/Ed25519 private key/),
    });
    expect(parseEventSigningKey('garbage')).toEqual({
      error: expect.stringMatching(/Ed25519 private key/),
    });
    expect(parseEventSigningKey('change-me-identity-event-private-key')).toEqual({
      error: expect.stringMatching(/placeholder/),
    });
  });
});

describe('eventKeyFingerprint', () => {
  it('is the same for a private key and its public half, different across producers', () => {
    expect(eventKeyFingerprint(ID.privateKey)).toBe(eventKeyFingerprint(ID.publicKey));
    expect(eventKeyFingerprint(ID.publicKey)).not.toBe(eventKeyFingerprint(GR.publicKey));
    expect(eventKeyFingerprint(ID.publicKey)).toMatch(/^sha256:[0-9a-f]{16}$/);
  });
});

describe('isPlaceholderSecret', () => {
  it('flags the published placeholders and dev-only values', () => {
    expect(isPlaceholderSecret('change-me-to-a-long-random-string-of-48-chars')).toBe(true);
    expect(isPlaceholderSecret('  CHANGE-ME-identity-hash-secret-000000000')).toBe(true);
    expect(isPlaceholderSecret('dev-only-identity-hash-secret-not-for-production')).toBe(true);
    expect(isPlaceholderSecret('i'.repeat(40))).toBe(false);
  });
});

describe('eventKeyIssues', () => {
  const ok = {
    nodeEnv: 'production',
    signing: { key: GR.privateKey, delivers: true },
    verifyKeys: { identity: [ID.publicKey] },
    requiredSources: ['identity'],
  };

  it('accepts distinct, real keys', () => {
    expect(eventKeyIssues(ok)).toEqual([]);
  });

  it('requires the private key of a producer in production, even with no subscribers', () => {
    expect(eventKeyIssues({ ...ok, signing: { key: undefined, delivers: false } })).toEqual([
      { path: 'EVENT_SIGNING_KEY', message: expect.stringMatching(/required/) },
    ]);
  });

  it('outside production requires it only when events are delivered', () => {
    const dev = { ...ok, nodeEnv: 'development' };
    expect(eventKeyIssues({ ...dev, signing: { key: undefined, delivers: true } })).toEqual([
      { path: 'EVENT_SIGNING_KEY', message: expect.stringMatching(/EVENT_SUBSCRIBERS/) },
    ]);
    expect(eventKeyIssues({ ...dev, signing: { key: undefined, delivers: false } })).toEqual([]);
  });

  it('requires a public key for every producer the service consumes', () => {
    expect(eventKeyIssues({ ...ok, verifyKeys: {} })).toEqual([
      { path: 'EVENT_VERIFY_KEYS', message: expect.stringMatching(/identity/) },
    ]);
  });

  it('refuses one public key listed for two producers', () => {
    expect(
      eventKeyIssues({
        ...ok,
        signing: undefined,
        verifyKeys: { identity: [ID.publicKey], groups: [ID.publicKey] },
        requiredSources: ['identity', 'groups'],
      }),
    ).toEqual([{ path: 'EVENT_VERIFY_KEYS', message: expect.stringMatching(/identity.*groups/) }]);
  });

  it("refuses a private key whose public half is listed as another producer's key", () => {
    expect(eventKeyIssues({ ...ok, verifyKeys: { identity: [GR.publicKey] } })).toEqual([
      { path: 'EVENT_SIGNING_KEY', message: expect.stringMatching(/identity/) },
    ]);
  });

  it('checks only signing-when-delivering outside production', () => {
    expect(
      eventKeyIssues({
        ...ok,
        nodeEnv: 'development',
        verifyKeys: { identity: [GR.publicKey], groups: [GR.publicKey] },
        requiredSources: ['identity', 'groups', 'other'],
      }),
    ).toEqual([]);
  });
});
