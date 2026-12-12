import { describe, expect, it } from 'vitest';
import { ConfigError } from '@ft/platform';
import { loadNotificationsConfig } from '../../src/config';

const env = {
  JWKS_URL: 'http://localhost:4001/.well-known/jwks.json',
  EVENT_SIGNING_SECRET: 's'.repeat(32),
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
  it('requires JWKS_URL and a strong legacy signing secret when one is given', () => {
    expect(() => loadNotificationsConfig({ ...env, JWKS_URL: undefined })).toThrow(ConfigError);
    expect(() => loadNotificationsConfig({ ...env, EVENT_SIGNING_SECRET: 'short' })).toThrow(
      /EVENT_SIGNING_SECRET/,
    );
  });

  // F9: notifications produces no events; it holds one verify key per producer it consumes.
  describe('event keys', () => {
    const ID = 'i'.repeat(40);
    const GR = 'g'.repeat(40);
    const keysOnly = { JWKS_URL: env.JWKS_URL, EVENT_VERIFY_KEYS: `identity:${ID},groups:${GR}` };
    const prod = {
      ...keysOnly,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://u:p@db:5432/notifications',
    };

    it('needs no signing secret of its own when verify keys are given', () => {
      const c = loadNotificationsConfig(keysOnly);
      expect(c.EVENT_VERIFY_KEYS).toEqual({ identity: [ID], groups: [GR] });
      expect(c.EVENT_SIGNING_SECRET).toBeUndefined();
    });

    it('needs either verify keys or (development only) the old shared secret', () => {
      expect(() => loadNotificationsConfig({ JWKS_URL: env.JWKS_URL })).toThrow(
        /EVENT_VERIFY_KEYS/,
      );
    });

    it('accepts distinct real keys in production', () => {
      expect(loadNotificationsConfig(prod).EVENT_VERIFY_KEYS).toEqual({
        identity: [ID],
        groups: [GR],
      });
    });

    it.each([
      ['a missing groups key', { EVENT_VERIFY_KEYS: `identity:${ID}` }, /groups/],
      [
        'one key shared by identity and groups',
        { EVENT_VERIFY_KEYS: `identity:${ID},groups:${ID}` },
        /share a key/,
      ],
      [
        'a placeholder key',
        { EVENT_VERIFY_KEYS: `identity:${ID},groups:change-me-${GR}` },
        /placeholder/,
      ],
      [
        'only the old shared secret',
        { EVENT_VERIFY_KEYS: undefined, EVENT_SIGNING_SECRET: ID },
        /EVENT_VERIFY_KEYS/,
      ],
    ])('refuses %s in production', (_label, patch, message) => {
      expect(() => loadNotificationsConfig({ ...prod, ...patch })).toThrow(message);
    });
  });
  it('refuses production without DATABASE_URL', () => {
    const keys = `identity:${'i'.repeat(32)},groups:${'g'.repeat(32)}`;
    expect(() =>
      loadNotificationsConfig({ ...env, EVENT_VERIFY_KEYS: keys, NODE_ENV: 'production' }),
    ).toThrow(/DATABASE_URL/);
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
