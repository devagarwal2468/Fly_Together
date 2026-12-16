import { describe, expect, it } from 'vitest';
import { loadGatewayConfig } from '../../src/config';

const env = {
  IDENTITY_URL: 'http://identity:4001',
  GROUPS_URL: 'http://groups:4002',
  NOTIFICATIONS_URL: 'http://notifications:4003',
  FLIGHTS_URL: 'http://flights:4004',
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
    ['10.0.0.0/8', '10.0.0.0/8'],
    ['loopback, 10.0.0.2', 'loopback,10.0.0.2'],
    ['uniquelocal,fd00::/8', 'uniquelocal,fd00::/8'],
  ])('parses TRUST_PROXY=%s', (raw, parsed) => {
    expect(loadGatewayConfig({ ...env, TRUST_PROXY: raw }).TRUST_PROXY).toBe(parsed);
  });

  it.each(['everyone', '1', '2', '10.0.0.0/8;rm'])('rejects TRUST_PROXY=%s', (raw) => {
    // Hop counts are refused: Fastify 5 treats a numeric trustProxy as "trust nothing".
    expect(() => loadGatewayConfig({ ...env, TRUST_PROXY: raw })).toThrow(/TRUST_PROXY/);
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

  it('refuses TRUST_PROXY=true in production: the left-most X-Forwarded-For would be client-controlled (F2)', () => {
    expect(() =>
      loadGatewayConfig({ ...env, NODE_ENV: 'production', TRUST_PROXY: 'true' }),
    ).toThrow(/TRUST_PROXY/);
    expect(
      loadGatewayConfig({ ...env, NODE_ENV: 'production', TRUST_PROXY: '10.0.0.0/8' }).TRUST_PROXY,
    ).toBe('10.0.0.0/8');
    expect(loadGatewayConfig({ ...env, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
  });

  it('takes an optional redis:// or rediss:// URL for shared rate limits', () => {
    expect(loadGatewayConfig(env).REDIS_URL).toBeUndefined();
    expect(loadGatewayConfig({ ...env, REDIS_URL: 'redis://cache:6379' }).REDIS_URL).toBe(
      'redis://cache:6379',
    );
    expect(
      loadGatewayConfig({ ...env, REDIS_URL: 'rediss://u:p@cache.example:6380/0' }).REDIS_URL,
    ).toBe('rediss://u:p@cache.example:6380/0');
    expect(() => loadGatewayConfig({ ...env, REDIS_URL: 'http://cache:6379' })).toThrow(
      /REDIS_URL/,
    );
  });
  it('takes an optional EDGE_PROXY_SECRET of at least 32 characters, never a placeholder', () => {
    expect(loadGatewayConfig(env).EDGE_PROXY_SECRET).toBeUndefined();
    const ok = 'x'.repeat(32);
    expect(loadGatewayConfig({ ...env, EDGE_PROXY_SECRET: ok }).EDGE_PROXY_SECRET).toBe(ok);
    expect(() => loadGatewayConfig({ ...env, EDGE_PROXY_SECRET: 'short' })).toThrow(
      /EDGE_PROXY_SECRET/,
    );
    expect(() =>
      loadGatewayConfig({ ...env, EDGE_PROXY_SECRET: 'change-me-to-a-long-random-string-here' }),
    ).toThrow(/EDGE_PROXY_SECRET: is a placeholder/);
  });
});
