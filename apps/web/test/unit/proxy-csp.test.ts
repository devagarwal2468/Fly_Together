import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** SECURE_COOKIES is read once at import, so each case loads proxy.ts fresh with its own env. */
async function cspFor(env: { NODE_ENV: string; SESSION_COOKIE_SECURE?: string }) {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', env.NODE_ENV);
  if (env.SESSION_COOKIE_SECURE === undefined) delete process.env.SESSION_COOKIE_SECURE;
  else vi.stubEnv('SESSION_COOKIE_SECURE', env.SESSION_COOKIE_SECURE);
  const { proxy } = await import('@/proxy');
  const res = await proxy(new NextRequest('http://192.168.1.5:3000/'));
  return res.headers.get('content-security-policy') ?? '';
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('proxy CSP: upgrade-insecure-requests', () => {
  it('is sent in production, where the site is served over HTTPS', async () => {
    expect(await cspFor({ NODE_ENV: 'production' })).toContain('upgrade-insecure-requests');
  });

  it('is left out for a plain-http demo (SESSION_COOKIE_SECURE=false), so sign-in does not hang', async () => {
    const csp = await cspFor({ NODE_ENV: 'production', SESSION_COOKIE_SECURE: 'false' });
    expect(csp).not.toContain('upgrade-insecure-requests');
    expect(csp).toContain("form-action 'self'");
  });

  it('is left out in development', async () => {
    expect(await cspFor({ NODE_ENV: 'development' })).not.toContain('upgrade-insecure-requests');
  });
});
