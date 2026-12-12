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
  it('requires JWKS_URL and a strong signing secret', () => {
    expect(() => loadNotificationsConfig({ ...env, JWKS_URL: undefined })).toThrow(ConfigError);
    expect(() => loadNotificationsConfig({ ...env, EVENT_SIGNING_SECRET: 'short' })).toThrow(
      /EVENT_SIGNING_SECRET/,
    );
  });
  it('refuses production without DATABASE_URL', () => {
    expect(() => loadNotificationsConfig({ ...env, NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
