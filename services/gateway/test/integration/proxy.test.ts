import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { buildGateway, deadUrl, startUpstream, testTokens, type FakeUpstream } from './helpers';

let identity: FakeUpstream;
let groups: FakeUpstream;
let notifications: FakeUpstream;
let gw: FastifyInstance;

beforeAll(async () => {
  identity = await startUpstream('identity');
  groups = await startUpstream('groups', (app) => {
    app.get('/groups/slow', async () => {
      await new Promise((r) => setTimeout(r, 1500));
      return { late: true };
    });
    app.post('/groups/full', async (_req, reply) =>
      reply
        .code(422)
        .send({ error: { code: 'BUSINESS_RULE', reason: 'GROUP_FULL', message: 'Full' } }),
    );
  });
  notifications = await startUpstream('notifications');
  gw = await buildGateway({
    identity: identity.url,
    groups: groups.url,
    notifications: notifications.url,
    env: { UPSTREAM_TIMEOUT_MS: '300' },
  });
  await gw.listen({ host: '127.0.0.1', port: 0 });
});

/** Sends the path bytes exactly as given (no client-side URL normalisation). */
function rawGet(path: string): Promise<{ status: number; body: string }> {
  const { port } = gw.server.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on('error', reject);
    req.end();
  });
}
afterAll(async () => {
  await gw.close();
  await Promise.all([identity.close(), groups.close(), notifications.close()]);
});
beforeEach(() => {
  for (const u of [identity, groups, notifications]) u.calls.length = 0;
});

const allCalls = () => [...identity.calls, ...groups.calls, ...notifications.calls];
const byName = (name: 'identity' | 'groups' | 'notifications') =>
  ({ identity, groups, notifications })[name];

describe('routing and path rewrites', () => {
  it.each([
    ['POST', '/api/auth/login', 'identity', '/auth/login'],
    ['POST', '/api/auth/register', 'identity', '/auth/register'],
    ['GET', '/api/me', 'identity', '/me'],
    ['PATCH', '/api/me', 'identity', '/me'],
    ['GET', '/api/admin/users?limit=5', 'identity', '/admin/users?limit=5'],
    ['GET', '/api/admin/identity-stats', 'identity', '/admin/stats'],
    ['GET', '/api/.well-known/jwks.json', 'identity', '/.well-known/jwks.json'],
    [
      'GET',
      '/api/groups/search?from=BLR&to=DEL&date=2027-01-05',
      'groups',
      '/groups/search?from=BLR&to=DEL&date=2027-01-05',
    ],
    ['POST', '/api/groups/g1/join', 'groups', '/groups/g1/join'],
    ['DELETE', '/api/groups/g1/membership', 'groups', '/groups/g1/membership'],
    ['GET', '/api/me/groups', 'groups', '/me/groups'],
    ['GET', '/api/me/bookings', 'groups', '/me/bookings'],
    ['POST', '/api/bookings/b1/cancel', 'groups', '/bookings/b1/cancel'],
    ['PUT', '/api/admin/groups/g1/status', 'groups', '/admin/groups/g1/status'],
    ['GET', '/api/admin/bookings', 'groups', '/admin/bookings'],
    ['GET', '/api/admin/group-stats', 'groups', '/admin/stats'],
    [
      'GET',
      '/api/notifications?unreadOnly=true',
      'notifications',
      '/notifications?unreadOnly=true',
    ],
    ['POST', '/api/notifications/read-all', 'notifications', '/notifications/read-all'],
  ] as const)('%s %s → %s %s', async (method, url, name, expected) => {
    const upstream = byName(name);
    const res = await gw.inject({ method, url, ...(method === 'GET' ? {} : { payload: {} }) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-upstream']).toBe(upstream.name);
    expect(upstream.calls).toHaveLength(1);
    expect(upstream.calls[0]).toMatchObject({ method, url: expected });
    expect(allCalls()).toHaveLength(1);
  });

  it('forwards JSON bodies and passes upstream status and body through', async () => {
    const res = await gw.inject({
      method: 'POST',
      url: '/api/groups/full',
      payload: { seats: 2 },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.reason).toBe('GROUP_FULL');

    const echo = await gw.inject({ method: 'POST', url: '/api/auth/login', payload: { a: 1 } });
    expect(echo.json().body).toEqual({ a: 1 });
  });

  it('always uses the configured upstream, whatever Host the client sends', async () => {
    const res = await gw.inject({
      method: 'GET',
      url: '/api/groups',
      headers: { host: 'attacker.example:8080' },
    });
    expect(res.statusCode).toBe(200);
    expect(groups.calls).toHaveLength(1);
    expect(groups.calls[0]!.headers.host).toBe(new URL(groups.url).host);
  });
});

describe('blocked and unknown paths', () => {
  it.each([
    '/internal/events',
    '/api/internal/events',
    '/api/unknown',
    '/api/admin/stats',
    '/api/me/password',
    '/groups',
  ])('%s → 404 envelope, nothing proxied', async (url) => {
    const res = await gw.inject({ method: 'POST', url, payload: {} });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    expect(res.json().error.requestId).toEqual(expect.any(String));
    expect(allCalls()).toHaveLength(0);
  });

  it.each([
    '/api/groups/%2e%2e/internal/events',
    '/api/groups/%2E%2E%2Finternal%2Fevents',
    '/api/notifications/..%2f..%2finternal%2fevents',
    '/api/groups/a%5c..%5cinternal',
    '/api/groups/%252e%252e/internal/events',
    '/api/groups/../internal/events',
    '/api/groups/g1%2Fjoin',
    '/api/groups/g1%2fmembers%2fall',
    '/api/notifications/x%00',
  ])('%s → 400 (path confusion), nothing proxied', async (url) => {
    // Raw HTTP: inject() would normalise %2e%2e and ../ through the WHATWG URL parser first.
    const res = await rawGet(url);
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body).error.code).toBe('VALIDATION_FAILED');
    expect(allCalls()).toHaveLength(0);
  });
});

describe('header forwarding', () => {
  it('forwards Authorization, Idempotency-Key, content-type and the incoming request id', async () => {
    const res = await gw.inject({
      method: 'POST',
      url: '/api/groups/g1/join',
      headers: {
        authorization: 'Bearer token-123',
        'idempotency-key': 'idem-42',
        'x-request-id': 'client-req-1',
      },
      payload: { seats: 1 },
    });
    expect(res.headers['x-request-id']).toBe('client-req-1');
    const h = groups.calls[0]!.headers;
    expect(h.authorization).toBe('Bearer token-123');
    expect(h['idempotency-key']).toBe('idem-42');
    expect(h['content-type']).toBe('application/json');
    expect(h['x-request-id']).toBe('client-req-1');
  });

  it('generates a request id when missing or unsafe and sends the same one upstream', async () => {
    for (const headers of [{}, { 'x-request-id': 'bad id with spaces\n' }]) {
      groups.calls.length = 0;
      const res = await gw.inject({ method: 'GET', url: '/api/groups', headers });
      const id = res.headers['x-request-id'];
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(groups.calls[0]!.headers['x-request-id']).toBe(id);
    }
  });

  it('strips spoofable, internal and hop-by-hop headers', async () => {
    await gw.inject({
      method: 'GET',
      url: '/api/me',
      headers: {
        'x-ft-signature': 't=1,v1=' + '0'.repeat(64),
        'x-middleware-subrequest': 'middleware:middleware:middleware',
        'x-user-id': 'someone-else',
        'x-user-role': 'ADMIN',
        'x-internal-call': '1',
        'x-forwarded-host': 'evil.example',
        'x-forwarded-proto': 'https',
        'x-real-ip': '6.6.6.6',
        forwarded: 'for=6.6.6.6',
        cookie: 'session=abc',
        'proxy-authorization': 'Basic Zm9vOmJhcg==',
        te: 'trailers',
        'keep-alive': 'timeout=5',
        connection: 'keep-alive, x-drop-me',
        'x-drop-me': '1',
      },
    });
    const h = identity.calls[0]!.headers;
    for (const name of [
      'x-ft-signature',
      'x-middleware-subrequest',
      'x-user-id',
      'x-user-role',
      'x-internal-call',
      'x-forwarded-host',
      'x-forwarded-proto',
      'x-real-ip',
      'forwarded',
      'cookie',
      'proxy-authorization',
      'te',
      'keep-alive',
      'x-drop-me',
    ]) {
      expect(h, name).not.toHaveProperty(name);
    }
  });

  it('without TRUST_PROXY ignores client X-Forwarded-For and reports the socket address', async () => {
    await gw.inject({
      method: 'GET',
      url: '/api/groups',
      headers: { 'x-forwarded-for': '6.6.6.6' },
      remoteAddress: '198.51.100.20',
    });
    expect(groups.calls[0]!.headers['x-forwarded-for']).toBe('198.51.100.20');
  });

  it('with TRUST_PROXY=<proxy address> forwards only the hop that proxy vouches for', async () => {
    const trusted = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { TRUST_PROXY: '10.0.0.2' },
    });
    try {
      await trusted.inject({
        method: 'GET',
        url: '/api/groups',
        headers: {
          'x-forwarded-for': '6.6.6.6, 203.0.113.7',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'evil.example',
          host: 'api.flytogether.example',
        },
        remoteAddress: '10.0.0.2',
      });
      const h = groups.calls[0]!.headers;
      // the trusted load balancer at 10.0.0.2 vouches for 203.0.113.7; 6.6.6.6 was client-supplied
      expect(h['x-forwarded-for']).toBe('203.0.113.7, 10.0.0.2');
      expect(h['x-forwarded-proto']).toBe('https');
    } finally {
      await trusted.close();
    }
  });
});

describe('rate limits behind the web BFF', () => {
  // The Next.js BFF calls the gateway from the server, so every visitor arrives from the web
  // server's address. With the web server trusted, each visitor must get their own bucket.
  it('gives each forwarded client its own bucket when the web server is a trusted proxy', async () => {
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { TRUST_PROXY: 'loopback', RATE_LIMIT_MAX: '2', AUTH_RATE_LIMIT_MAX: '100' },
    });
    try {
      const fromWeb = (client: string) =>
        g.inject({
          method: 'GET',
          url: '/api/groups',
          headers: { 'x-forwarded-for': client },
          remoteAddress: '127.0.0.1',
        });
      expect((await fromWeb('198.51.100.1')).statusCode).toBe(200);
      expect((await fromWeb('198.51.100.1')).statusCode).toBe(200);
      expect((await fromWeb('198.51.100.1')).statusCode).toBe(429);
      // a different visitor through the same web server is unaffected
      expect((await fromWeb('198.51.100.2')).statusCode).toBe(200);
      expect(groups.calls.at(-1)!.headers['x-forwarded-for']).toBe('198.51.100.2, 127.0.0.1');
    } finally {
      await g.close();
    }
  });

  it('an untrusted caller cannot pick its bucket by sending X-Forwarded-For', async () => {
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { TRUST_PROXY: 'loopback', RATE_LIMIT_MAX: '2', AUTH_RATE_LIMIT_MAX: '100' },
    });
    try {
      const spoof = (client: string) =>
        g.inject({
          method: 'GET',
          url: '/api/groups',
          headers: { 'x-forwarded-for': client },
          remoteAddress: '203.0.113.50',
        });
      expect((await spoof('1.1.1.1')).statusCode).toBe(200);
      expect((await spoof('2.2.2.2')).statusCode).toBe(200);
      expect((await spoof('3.3.3.3')).statusCode).toBe(429);
    } finally {
      await g.close();
    }
  });
});

describe('rate limits behind a web server without a fixed address (EDGE_PROXY_SECRET)', () => {
  // On Vercel the BFF reaches the gateway from changing public addresses, so TRUST_PROXY has
  // nothing to list. The web server vouches for the visitor with a shared secret instead.
  const SECRET = 'integration-edge-secret-0123456789abcdef';
  const edge = (g: FastifyInstance, client: string, secret = SECRET, url = '/api/groups') =>
    g.inject({
      method: url === '/api/groups' ? 'GET' : 'POST',
      url,
      headers: { 'x-ft-edge-auth': secret, 'x-ft-client-ip': client },
      remoteAddress: '198.51.100.99',
      ...(url === '/api/groups' ? {} : { payload: {} }),
    });

  it('gives each vouched-for visitor their own bucket and forwards their address', async () => {
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { EDGE_PROXY_SECRET: SECRET, RATE_LIMIT_MAX: '2', AUTH_RATE_LIMIT_MAX: '100' },
    });
    try {
      expect((await edge(g, '203.0.113.1')).statusCode).toBe(200);
      expect((await edge(g, '203.0.113.1')).statusCode).toBe(200);
      expect((await edge(g, '203.0.113.1')).statusCode).toBe(429);
      expect((await edge(g, '203.0.113.2')).statusCode).toBe(200);
      const h = groups.calls.at(-1)!.headers;
      expect(h['x-forwarded-for']).toBe('203.0.113.2, 198.51.100.99');
      expect(h).not.toHaveProperty('x-ft-edge-auth');
      expect(h).not.toHaveProperty('x-ft-client-ip');
    } finally {
      await g.close();
    }
  });

  it('applies the per-visitor budget to sign-in too', async () => {
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { EDGE_PROXY_SECRET: SECRET, RATE_LIMIT_MAX: '100', AUTH_RATE_LIMIT_MAX: '1' },
    });
    try {
      expect((await edge(g, '203.0.113.1', SECRET, '/api/auth/login')).statusCode).toBe(200);
      expect((await edge(g, '203.0.113.1', SECRET, '/api/auth/login')).statusCode).toBe(429);
      expect((await edge(g, '203.0.113.2', SECRET, '/api/auth/login')).statusCode).toBe(200);
      expect(identity.calls.at(-1)!.headers['x-forwarded-for']).toBe('203.0.113.2, 198.51.100.99');
    } finally {
      await g.close();
    }
  });

  it('a caller without the secret cannot pick its bucket or its forwarded address', async () => {
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { EDGE_PROXY_SECRET: SECRET, RATE_LIMIT_MAX: '2', AUTH_RATE_LIMIT_MAX: '100' },
    });
    try {
      const wrong = 'not-the-secret-but-also-long-enough-000';
      expect((await edge(g, '1.1.1.1', wrong)).statusCode).toBe(200);
      expect(groups.calls.at(-1)!.headers['x-forwarded-for']).toBe('198.51.100.99');
      expect((await edge(g, '2.2.2.2', wrong)).statusCode).toBe(200);
      expect((await edge(g, '3.3.3.3', wrong)).statusCode).toBe(429);
    } finally {
      await g.close();
    }
  });
});

describe('rate limits for signed-in people', () => {
  // Mobile carriers often put many subscribers behind one public IPv4 address (carrier-grade NAT),
  // so a per-IP budget would let one busy neighbour lock out everyone else on that address.
  // A verified access token gives the person their own bucket instead.
  it('gives each signed-in user their own bucket even when they share an IP', async () => {
    const { verifyToken, tokenFor } = await testTokens();
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { RATE_LIMIT_MAX: '2', AUTH_RATE_LIMIT_MAX: '100' },
      verifyToken,
    });
    try {
      const [asha, ravi] = await Promise.all([tokenFor('asha', 'USER'), tokenFor('ravi', 'USER')]);
      const get = (token: string) =>
        g.inject({
          method: 'GET',
          url: '/api/groups',
          headers: { authorization: `Bearer ${token}` },
          remoteAddress: '100.64.0.9',
        });
      expect((await get(asha)).statusCode).toBe(200);
      expect((await get(asha)).statusCode).toBe(200);
      expect((await get(asha)).statusCode).toBe(429);
      expect((await get(ravi)).statusCode).toBe(200); // same IP, different person
    } finally {
      await g.close();
    }
  });

  it('an invalid token cannot buy a fresh bucket: it counts against the IP', async () => {
    const { verifyToken } = await testTokens();
    const g = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: notifications.url,
      env: { RATE_LIMIT_MAX: '2', AUTH_RATE_LIMIT_MAX: '100' },
      verifyToken,
    });
    try {
      const forged = (n: number) =>
        g.inject({
          method: 'GET',
          url: '/api/groups',
          headers: { authorization: `Bearer forged.token.${n}` },
          remoteAddress: '203.0.113.77',
        });
      expect((await forged(1)).statusCode).toBe(200);
      expect((await forged(2)).statusCode).toBe(200);
      expect((await forged(3)).statusCode).toBe(429);
      // and anonymous requests from that IP share the same, now empty, bucket
      const anon = await g.inject({
        method: 'GET',
        url: '/api/groups',
        remoteAddress: '203.0.113.77',
      });
      expect(anon.statusCode).toBe(429);
    } finally {
      await g.close();
    }
  });
});

describe('upstream failures', () => {
  it('upstream down → 503 UPSTREAM_UNAVAILABLE envelope', async () => {
    const down = await buildGateway({
      identity: identity.url,
      groups: await deadUrl(),
      notifications: notifications.url,
    });
    try {
      const res = await down.inject({ method: 'GET', url: '/api/groups' });
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('UPSTREAM_UNAVAILABLE');
      expect(res.json().error.requestId).toBe(res.headers['x-request-id']);
    } finally {
      await down.close();
    }
  });

  it('upstream slower than UPSTREAM_TIMEOUT_MS → 503', async () => {
    const res = await gw.inject({ method: 'GET', url: '/api/groups/slow' });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('UPSTREAM_UNAVAILABLE');
  });

  it('rejects bodies over 64KB with 413 before proxying', async () => {
    const res = await gw.inject({
      method: 'POST',
      url: '/api/groups',
      payload: { blob: 'x'.repeat(70 * 1024) },
    });
    expect(res.statusCode).toBe(413);
    expect(allCalls()).toHaveLength(0);
  });
});

describe('health', () => {
  it('liveness is local; readiness needs every upstream', async () => {
    expect((await gw.inject('/health/live')).json()).toEqual({ status: 'ok', service: 'gateway' });
    expect((await gw.inject('/health/ready')).statusCode).toBe(200);

    const partial = await buildGateway({
      identity: identity.url,
      groups: groups.url,
      notifications: await deadUrl(),
    });
    try {
      expect((await partial.inject('/health/ready')).statusCode).toBe(503);
    } finally {
      await partial.close();
    }
  });

  it('sets security headers (helmet)', async () => {
    const res = await gw.inject('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
