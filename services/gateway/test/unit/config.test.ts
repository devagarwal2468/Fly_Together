import { describe, expect, it } from 'vitest';
import { ConfigError } from '@ft/platform';
import { loadGatewayConfig } from '../../src/config';

const env = {
  IDENTITY_URL: 'http://identity:4001',
  GROUPS_URL: 'http://groups:4002',
  NOTIFICATIONS_URL: 'http://notifications:4003',
  JWKS_URL: 'http://identity:4001/.well-known/jwks.json',
  CORS_ORIGINS: 'http://localhost:3000, https://app.flytogether.example',
};

describe('gateway config', () => {
  it('applies defaults', () => {
    const c = loadGatewayConfig(env);
    expect(c.PORT).toBe(4000);
    expect(c.SERVICE_NAME).toBe('gateway');
    expect(c.RATE_LIMIT_MAX).toBe(300);
    expect(c.AUTH_RATE_LIMIT_MAX).toBe(10);
    expect(c.UPSTREAM_TIMEOUT_MS).toBe(10_000);
    expect(c.TRUST_PROXY).toBe(false);
    expect(c.CORS_ORIGINS).toEqual(['http://localhost:3000', 'https://app.flytogether.example']);
  });

  it('does not need DATABASE_URL in production (the gateway has no database)', () => {
    expect(loadGatewayConfig({ ...env, NODE_ENV: 'production' }).NODE_ENV).toBe('production');
  });

  it.each([
    ['true', true],
    ['false', false],
    ['1', 1],
    ['2', 2],
  ])('parses TRUST_PROXY=%s', (raw, parsed) => {
    expect(loadGatewayConfig({ ...env, TRUST_PROXY: raw }).TRUST_PROXY).toBe(parsed);
  });

  it('rejects an invalid TRUST_PROXY', () => {
    expect(() => loadGatewayConfig({ ...env, TRUST_PROXY: 'everyone' })).toThrow(ConfigError);
  });

  it('rejects a wildcard CORS origin in production but allows it in development', () => {
    expect(() => loadGatewayConfig({ ...env, NODE_ENV: 'production', CORS_ORIGINS: '*' })).toThrow(
      /CORS_ORIGINS/,
    );
    expect(loadGatewayConfig({ ...env, CORS_ORIGINS: '*' }).CORS_ORIGINS).toEqual(['*']);
  });

  it('requires absolute http(s) upstream URLs', () => {
    expect(() => loadGatewayConfig({ ...env, GROUPS_URL: 'groups:4002' })).toThrow(/GROUPS_URL/);
    expect(() => loadGatewayConfig({ ...env, GROUPS_URL: 'file:///etc/passwd' })).toThrow(
      /GROUPS_URL/,
    );
    expect(() => loadGatewayConfig({ ...env, IDENTITY_URL: undefined })).toThrow(/IDENTITY_URL/);
  });
});
