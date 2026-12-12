import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { FastifyInstance } from 'fastify';
import { buildGateway, startUpstream, type FakeUpstream } from './helpers';

let identity: FakeUpstream;
let groups: FakeUpstream;
let notifications: FakeUpstream;
const gateways: FastifyInstance[] = [];

beforeAll(async () => {
  identity = await startUpstream('identity');
  groups = await startUpstream('groups');
  notifications = await startUpstream('notifications');
});
afterAll(async () => {
  await Promise.all(gateways.map((g) => g.close()));
  await Promise.all([identity.close(), groups.close(), notifications.close()]);
});

async function gateway(env: Record<string, string> = {}) {
  const g = await buildGateway({
    identity: identity.url,
    groups: groups.url,
    notifications: notifications.url,
    env,
  });
  gateways.push(g);
  return g;
}

describe('rate limiting (supertest)', () => {
  it('returns a 429 RATE_LIMITED envelope after AUTH_RATE_LIMIT_MAX login attempts', async () => {
    const g = await gateway({ AUTH_RATE_LIMIT_MAX: '3' });
    for (let i = 0; i < 3; i++) {
      await request(g.server)
        .post('/api/auth/login')
        .send({ email: 'a@b.co', password: 'x' })
        .expect(200);
    }
    const res = await request(g.server)
      .post('/api/auth/login')
      .send({ email: 'a@b.co', password: 'x' })
      .expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.body.error.requestId).toEqual(expect.any(String));
    expect(res.headers['retry-after']).toBeDefined();
    expect(identity.calls.filter((c) => c.url === '/auth/login')).toHaveLength(3);
  });

  it.each([
    '/api/auth/register',
    '/api/auth/refresh',
    // F6: every code request costs an SMS and every confirm is a guess at a 6-digit code.
    '/api/me/phone/verification',
    '/api/me/phone/verification/resend',
    '/api/me/phone/verification/confirm',
  ])('applies the auth limit to POST %s', async (path) => {
    const g = await gateway({ AUTH_RATE_LIMIT_MAX: '2' });
    await request(g.server).post(path).send({}).expect(200);
    await request(g.server).post(path).send({}).expect(200);
    await request(g.server).post(path).send({}).expect(429);
  });

  it('applies RATE_LIMIT_MAX to everything else', async () => {
    const g = await gateway({ RATE_LIMIT_MAX: '4', AUTH_RATE_LIMIT_MAX: '100' });
    for (let i = 0; i < 4; i++) await request(g.server).get('/api/groups').expect(200);
    const res = await request(g.server).get('/api/groups').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(res.headers['x-ratelimit-limit']).toBe('4');
  });

  it('does not rate limit health checks', async () => {
    const g = await gateway({ RATE_LIMIT_MAX: '1' });
    for (let i = 0; i < 3; i++) await request(g.server).get('/health/live').expect(200);
  });
});

describe('CORS allowlist (supertest)', () => {
  it('answers a preflight from an allowed origin', async () => {
    const g = await gateway({ CORS_ORIGINS: 'http://localhost:3000,https://app.example' });
    const res = await request(g.server)
      .options('/api/groups')
      .set('Origin', 'https://app.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type,idempotency-key');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://app.example');
    expect(res.headers['access-control-allow-methods']).toContain('POST');
    expect(res.headers['access-control-allow-headers']).toMatch(/idempotency-key/i);
    expect(groups.calls.some((c) => c.method === 'OPTIONS')).toBe(false);
  });

  it('adds CORS headers to actual responses for allowed origins only', async () => {
    const g = await gateway({ CORS_ORIGINS: 'http://localhost:3000' });
    const ok = await request(g.server)
      .get('/api/groups')
      .set('Origin', 'http://localhost:3000')
      .expect(200);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(ok.headers['access-control-expose-headers']).toMatch(/x-request-id/i);
    expect(ok.headers.vary).toMatch(/origin/i);

    const denied = await request(g.server).get('/api/groups').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('gives no CORS grant to a disallowed preflight', async () => {
    const g = await gateway({ CORS_ORIGINS: 'http://localhost:3000' });
    const res = await request(g.server)
      .options('/api/groups')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'DELETE');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
