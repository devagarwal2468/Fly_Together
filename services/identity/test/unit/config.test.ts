import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ConfigError } from '@ft/platform';
import {
  DEV_EVENT_SIGNING_SECRET,
  DEV_PHONE_OTP_SECRET,
  loadIdentityConfig,
} from '../../src/config';
import { checkPasswordPolicy } from '../../src/services/password-policy';

/** The committed .env.example, parsed (KEY=value lines). */
const envExample = Object.fromEntries(
  readFileSync(new URL('../../../../.env.example', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
) as Record<string, string>;

const pem = generateKeyPairSync('ed25519')
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();
const SECRET = 's'.repeat(32);
const prodBase = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://u:p@db:5432/identity',
  JWT_PRIVATE_KEY: pem,
  EVENT_SIGNING_SECRET: SECRET,
  PHONE_OTP_SECRET: 'p'.repeat(32),
};

describe('identity config', () => {
  it('applies defaults in development', () => {
    const c = loadIdentityConfig({});
    expect(c.SERVICE_NAME).toBe('identity');
    expect(c.PORT).toBe(4001);
    expect(c.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(c.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(c.EVENT_SUBSCRIBERS).toEqual([]);
    expect(c.EVENT_SIGNING_SECRET).toBe(DEV_EVENT_SIGNING_SECRET);
    expect(c.JWT_PRIVATE_KEY).toBeUndefined();
    expect(c.ADMIN_EMAIL).toBeUndefined();
    expect(c.OUTBOX_RETENTION_DAYS).toBe(7);
  });

  it('parses OUTBOX_RETENTION_DAYS and refuses nonsense', () => {
    expect(loadIdentityConfig({ OUTBOX_RETENTION_DAYS: '30' }).OUTBOX_RETENTION_DAYS).toBe(30);
    expect(() => loadIdentityConfig({ OUTBOX_RETENTION_DAYS: '0' })).toThrow(
      /OUTBOX_RETENTION_DAYS/,
    );
  });

  it('parses subscribers as csv and coerces numbers', () => {
    const c = loadIdentityConfig({
      EVENT_SUBSCRIBERS: 'http://a/internal/events, http://b/internal/events',
      ACCESS_TOKEN_TTL_SECONDS: '600',
      REFRESH_TOKEN_TTL_DAYS: '7',
    });
    expect(c.EVENT_SUBSCRIBERS).toEqual(['http://a/internal/events', 'http://b/internal/events']);
    expect(c.ACCESS_TOKEN_TTL_SECONDS).toBe(600);
    expect(c.REFRESH_TOKEN_TTL_DAYS).toBe(7);
  });

  it('accepts a complete production config', () => {
    const c = loadIdentityConfig(prodBase);
    expect(c.NODE_ENV).toBe('production');
    expect(c.JWT_PRIVATE_KEY).toContain('BEGIN PRIVATE KEY');
  });

  it('accepts a PEM whose newlines were escaped as \\n (single-line env var)', () => {
    const c = loadIdentityConfig({ JWT_PRIVATE_KEY: pem.replace(/\n/g, '\\n') });
    expect(c.JWT_PRIVATE_KEY).toBe(pem);
  });

  it.each([
    ['JWT_PRIVATE_KEY', { JWT_PRIVATE_KEY: undefined }],
    ['EVENT_SIGNING_SECRET', { EVENT_SIGNING_SECRET: undefined }],
    ['DATABASE_URL', { DATABASE_URL: undefined }],
    ['PHONE_OTP_SECRET', { PHONE_OTP_SECRET: undefined }],
  ])('refuses to start in production without %s', (key, override) => {
    expect(() => loadIdentityConfig({ ...prodBase, ...override })).toThrow(ConfigError);
    expect(() => loadIdentityConfig({ ...prodBase, ...override })).toThrow(key);
  });

  it('refuses the development signing secret in production', () => {
    expect(() =>
      loadIdentityConfig({ ...prodBase, EVENT_SIGNING_SECRET: DEV_EVENT_SIGNING_SECRET }),
    ).toThrow(/EVENT_SIGNING_SECRET/);
  });

  it('phone verification (F6): a dev OTP secret and a per-IP daily cap of 30 by default', () => {
    const c = loadIdentityConfig({});
    expect(c.PHONE_OTP_SECRET).toBe(DEV_PHONE_OTP_SECRET);
    expect(c.PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY).toBe(30);
    expect(
      loadIdentityConfig({ PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY: '500' })
        .PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY,
    ).toBe(500);
    expect(() => loadIdentityConfig({ PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY: '0' })).toThrow(
      /PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY/,
    );
    expect(() => loadIdentityConfig({ PHONE_OTP_SECRET: 'short' })).toThrow(/PHONE_OTP_SECRET/);
  });

  it('refuses the development and example PHONE_OTP_SECRET in production', () => {
    expect(envExample.PHONE_OTP_SECRET).toMatch(/^change-me/);
    for (const value of [DEV_PHONE_OTP_SECRET, envExample.PHONE_OTP_SECRET]) {
      expect(() => loadIdentityConfig({ ...prodBase, PHONE_OTP_SECRET: value })).toThrow(
        /PHONE_OTP_SECRET/,
      );
    }
  });

  it('rejects a short signing secret', () => {
    expect(() => loadIdentityConfig({ EVENT_SIGNING_SECRET: 'short' })).toThrow(ConfigError);
  });

  it('rejects a JWT_PRIVATE_KEY that is not an Ed25519 PKCS8 PEM', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    expect(() => loadIdentityConfig({ JWT_PRIVATE_KEY: rsa })).toThrow(/JWT_PRIVATE_KEY/);
    expect(() => loadIdentityConfig({ JWT_PRIVATE_KEY: 'garbage' })).toThrow(/JWT_PRIVATE_KEY/);
  });

  it('requires ADMIN_EMAIL and ADMIN_PASSWORD together, with a policy-length password', () => {
    expect(() => loadIdentityConfig({ ADMIN_EMAIL: 'ops@example.com' })).toThrow(/ADMIN_PASSWORD/);
    expect(() => loadIdentityConfig({ ADMIN_PASSWORD: 'a long admin passphrase' })).toThrow(
      /ADMIN_EMAIL/,
    );
    expect(() =>
      loadIdentityConfig({ ADMIN_EMAIL: 'ops@example.com', ADMIN_PASSWORD: 'short' }),
    ).toThrow(/ADMIN_PASSWORD/);
    const c = loadIdentityConfig({
      ADMIN_EMAIL: ' Ops@Example.com ',
      ADMIN_PASSWORD: 'a long admin passphrase',
    });
    expect(c.ADMIN_EMAIL).toBe('ops@example.com');
  });

  it('defaults POLICY_VERSION to 2026-12-12 and TRUST_PROXY to false', () => {
    const c = loadIdentityConfig({});
    expect(c.POLICY_VERSION).toBe('2026-12-12');
    expect(c.TRUST_PROXY).toBe(false);
    const d = loadIdentityConfig({ POLICY_VERSION: '2027-01-01', TRUST_PROXY: 'true' });
    expect(d.POLICY_VERSION).toBe('2027-01-01');
    expect(d.TRUST_PROXY).toBe(true);
    expect(() => loadIdentityConfig({ TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
  });

  // F9b: `cp .env.example .env && docker compose up` runs with NODE_ENV=production; the public
  // example values must not be accepted there.
  describe('placeholders from .env.example', () => {
    it('refuses the example identity event secret in production', () => {
      expect(envExample.IDENTITY_EVENT_SECRET).toBeTruthy();
      expect(() =>
        loadIdentityConfig({ ...prodBase, EVENT_SIGNING_SECRET: envExample.IDENTITY_EVENT_SECRET }),
      ).toThrow(/EVENT_SIGNING_SECRET/);
    });

    it('refuses the dev-only key from scripts/dev.mjs in production', () => {
      expect(() =>
        loadIdentityConfig({
          ...prodBase,
          EVENT_SIGNING_SECRET: 'dev-only-identity-event-key-not-for-production-01',
        }),
      ).toThrow(/EVENT_SIGNING_SECRET/);
    });

    it.each([
      ['the current example', () => envExample.ADMIN_PASSWORD!],
      ['the previous example', () => 'change-me-admin-password'],
    ])('refuses %s ADMIN_PASSWORD in production', (_label, password) => {
      expect(() =>
        loadIdentityConfig({
          ...prodBase,
          ADMIN_EMAIL: envExample.ADMIN_EMAIL,
          ADMIN_PASSWORD: password(),
        }),
      ).toThrow(/ADMIN_PASSWORD/);
    });

    it('still accepts them outside production (local development)', () => {
      const c = loadIdentityConfig({
        EVENT_SIGNING_SECRET: envExample.IDENTITY_EVENT_SECRET,
        ADMIN_EMAIL: envExample.ADMIN_EMAIL,
        ADMIN_PASSWORD: envExample.ADMIN_PASSWORD,
      });
      expect(c.ADMIN_EMAIL).toBe(envExample.ADMIN_EMAIL);
    });

    it('ships an admin pair that passes the password policy, so a dev boot does not fail', () => {
      expect(
        checkPasswordPolicy(envExample.ADMIN_PASSWORD!, { email: envExample.ADMIN_EMAIL! }),
      ).toEqual([]);
    });
  });

  // F15: dead letters are kept as evidence, then deleted.
  it('defaults DEAD_LETTER_RETENTION_DAYS to 30', () => {
    expect(loadIdentityConfig({}).DEAD_LETTER_RETENTION_DAYS).toBe(30);
    expect(
      loadIdentityConfig({ DEAD_LETTER_RETENTION_DAYS: '90' }).DEAD_LETTER_RETENTION_DAYS,
    ).toBe(90);
    expect(() => loadIdentityConfig({ DEAD_LETTER_RETENTION_DAYS: '0' })).toThrow(
      /DEAD_LETTER_RETENTION_DAYS/,
    );
  });
});
