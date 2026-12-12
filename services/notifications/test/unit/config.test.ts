import { describe, expect, it } from 'vitest';
import { ConfigError } from '@ft/platform';
import { createEventKeyPair } from '@ft/platform/testing';
import { loadNotificationsConfig } from '../../src/config';

const IDENTITY = createEventKeyPair();
const GROUPS = createEventKeyPair();
const env = {
  JWKS_URL: 'http://localhost:4001/.well-known/jwks.json',
  EVENT_VERIFY_KEYS: `identity:${IDENTITY.publicKeyEnv},groups:${GROUPS.publicKeyEnv}`,
};

describe('notifications config', () => {
  it('applies defaults: port 4003, log channels off', () => {
    const c = loadNotificationsConfig(env);
    expect(c.PORT).toBe(4003);
    expect(c.SERVICE_NAME).toBe('notifications');
    expect(c.NOTIFY_EMAIL_LOG).toBe(false);
    expect(c.NOTIFY_SMS_LOG).toBe(false);
  });
  it('parses channel flags strictly', () => {
    const c = loadNotificationsConfig({
      ...env,
      NOTIFY_EMAIL_LOG: 'true',
      NOTIFY_SMS_LOG: 'false',
    });
    expect(c.NOTIFY_EMAIL_LOG).toBe(true);
    expect(c.NOTIFY_SMS_LOG).toBe(false);
    expect(() => loadNotificationsConfig({ ...env, NOTIFY_SMS_LOG: 'yes' })).toThrow(ConfigError);
  });
  it('requires JWKS_URL', () => {
    expect(() => loadNotificationsConfig({ ...env, JWKS_URL: undefined })).toThrow(ConfigError);
  });

  // F9: notifications produces no events; it holds only the public key of each producer.
  describe('event keys', () => {
    const prod = { ...env, NODE_ENV: 'production', DATABASE_URL: 'postgres://u:p@db/n' };

    it('holds public keys only: no signing key of its own, nothing that can sign', () => {
      const c = loadNotificationsConfig(env);
      expect(c.EVENT_VERIFY_KEYS.identity?.[0]?.equals(IDENTITY.publicKey)).toBe(true);
      expect(c.EVENT_VERIFY_KEYS.groups?.[0]?.equals(GROUPS.publicKey)).toBe(true);
      for (const k of Object.values(c.EVENT_VERIFY_KEYS).flat()) expect(k.type).toBe('public');
      expect(c).not.toHaveProperty('EVENT_SIGNING_KEY');
      expect(c).not.toHaveProperty('EVENT_SIGNING_SECRET');
    });

    it('needs EVENT_VERIFY_KEYS in every environment (the old shared secret is gone)', () => {
      expect(() => loadNotificationsConfig({ JWKS_URL: env.JWKS_URL })).toThrow(
        /EVENT_VERIFY_KEYS/,
      );
      expect(() =>
        loadNotificationsConfig({ JWKS_URL: env.JWKS_URL, EVENT_SIGNING_SECRET: 's'.repeat(40) }),
      ).toThrow(/EVENT_VERIFY_KEYS/);
    });

    it('accepts distinct real keys in production', () => {
      expect(Object.keys(loadNotificationsConfig(prod).EVENT_VERIFY_KEYS).sort()).toEqual([
        'groups',
        'identity',
      ]);
    });

    it.each([
      [
        'a missing groups key',
        { EVENT_VERIFY_KEYS: `identity:${IDENTITY.publicKeyEnv}` },
        /groups/,
      ],
      [
        'one key shared by identity and groups',
        {
          EVENT_VERIFY_KEYS: `identity:${IDENTITY.publicKeyEnv},groups:${IDENTITY.publicKeyEnv}`,
        },
        /share a key/,
      ],
      [
        'a private key',
        { EVENT_VERIFY_KEYS: `identity:${IDENTITY.privateKeyEnv},groups:${GROUPS.publicKeyEnv}` },
        /identity.*not a private key/,
      ],
      [
        'the .env.example placeholders',
        {
          EVENT_VERIFY_KEYS:
            'identity:change-me-identity-event-public-key,groups:change-me-groups-event-public-key',
        },
        /identity: is a placeholder[\s\S]*groups: is a placeholder/,
      ],
    ])('refuses %s in production', (_label, patch, message) => {
      expect(() => loadNotificationsConfig({ ...prod, ...patch })).toThrow(message);
    });
  });
  it('refuses production without DATABASE_URL', () => {
    expect(() => loadNotificationsConfig({ ...env, NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL/,
    );
  });

  // F15: consumer dedupe rows are purged after this many days.
  it('defaults PROCESSED_EVENTS_RETENTION_DAYS to 35 (at least 2)', () => {
    expect(loadNotificationsConfig(env).PROCESSED_EVENTS_RETENTION_DAYS).toBe(35);
    expect(
      loadNotificationsConfig({ ...env, PROCESSED_EVENTS_RETENTION_DAYS: '60' })
        .PROCESSED_EVENTS_RETENTION_DAYS,
    ).toBe(60);
    expect(() => loadNotificationsConfig({ ...env, PROCESSED_EVENTS_RETENTION_DAYS: '1' })).toThrow(
      /PROCESSED_EVENTS_RETENTION_DAYS/,
    );
  });
});
