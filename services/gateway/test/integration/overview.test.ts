import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildGateway, deadUrl, startUpstream, testTokens, type FakeUpstream } from './helpers';

let identity: FakeUpstream;
let groups: FakeUpstream;
let notifications: FakeUpstream;
let gw: FastifyInstance;
let tokens: Awaited<ReturnType<typeof testTokens>>;
let groupsStatsStatus = 200;

beforeAll(async () => {
  tokens = await testTokens();
  identity = await startUpstream('identity', (app, calls) => {
    app.get('/admin/stats', async (req) => {
      calls.push({ method: req.method, url: req.url, headers: req.headers, body: null });
      return { totalUsers: 12, newLast7Days: 3 };
    });
  });
  groups = await startUpstream('groups', (app, calls) => {
    app.get('/admin/stats', async (req, reply) => {
      calls.push({ method: req.method, url: req.url, headers: req.headers, body: null });
      return reply.code(groupsStatsStatus).send({ totalGroups: 4, byStatus: { GATHERING: 3 } });
    });
  });
  notifications = await startUpstream('notifications');
  gw = await buildGateway({
    identity: identity.url,
    groups: groups.url,
    notifications: notifications.url,
    verifyToken: tokens.verifyToken,
  });
});
afterAll(async () => {
  await gw.close();
  await Promise.all([identity.close(), groups.close(), notifications.close()]);
});

const overview = (token?: string) =>
  gw.inject({
    method: 'GET',
    url: '/api/admin/overview',
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

describe('GET /api/admin/overview', () => {
  it('composes identity and groups stats for an admin, forwarding the token', async () => {
    const token = await tokens.tokenFor('admin-1', 'ADMIN');
    const res = await overview(token);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      users: { totalUsers: 12, newLast7Days: 3 },
      groups: { totalGroups: 4, byStatus: { GATHERING: 3 } },
    });
    const idCall = identity.calls.at(-1)!;
    const grCall = groups.calls.at(-1)!;
    expect(idCall.url).toBe('/admin/stats');
    expect(grCall.url).toBe('/admin/stats');
    expect(idCall.headers.authorization).toBe(`Bearer ${token}`);
    expect(grCall.headers.authorization).toBe(`Bearer ${token}`);
    expect(idCall.headers['x-request-id']).toBe(res.headers['x-request-id']);
  });

  it('401 without a token, nothing called upstream', async () => {
    const before = identity.calls.length + groups.calls.length;
    const res = await overview();
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
    expect(identity.calls.length + groups.calls.length).toBe(before);
  });

  it('401 with a token the gateway cannot verify', async () => {
    const other = await testTokens();
    const res = await overview(await other.tokenFor('admin-1', 'ADMIN'));
    expect(res.statusCode).toBe(401);
  });

  it('403 for a non-admin', async () => {
    const res = await overview(await tokens.tokenFor('user-1', 'USER'));
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('FORBIDDEN');
  });

  it('503 when one side fails (non-2xx)', async () => {
    groupsStatsStatus = 500;
    try {
      const res = await overview(await tokens.tokenFor('admin-1', 'ADMIN'));
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('UPSTREAM_UNAVAILABLE');
    } finally {
      groupsStatsStatus = 200;
    }
  });

  it('503 when one side is down', async () => {
    const partial = await buildGateway({
      identity: identity.url,
      groups: await deadUrl(),
      notifications: notifications.url,
      verifyToken: tokens.verifyToken,
    });
    try {
      const res = await partial.inject({
        method: 'GET',
        url: '/api/admin/overview',
        headers: { authorization: `Bearer ${await tokens.tokenFor('admin-1', 'ADMIN')}` },
      });
      expect(res.statusCode).toBe(503);
    } finally {
      await partial.close();
    }
  });
});
