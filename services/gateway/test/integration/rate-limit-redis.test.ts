import { randomInt } from 'node:crypto';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildGateway, startUpstream, type FakeUpstream } from './helpers';

// A shared Redis is only in CI (service container); the "Redis is down" case runs everywhere.
const redisUrl = process.env.TEST_REDIS_URL;

let identity: FakeUpstream;
let groups: FakeUpstream;
let notifications: FakeUpstream;
const closers: Array<() => Promise<unknown>> = [];

beforeAll(async () => {
  [identity, groups, notifications] = await Promise.all([
    startUpstream('identity'),
    startUpstream('groups'),
    startUpstream('notifications'),
  ]);
});
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});
afterAll(async () => {
  await Promise.all([identity.close(), groups.close(), notifications.close()]);
});

/** A gateway replica with RATE_LIMIT_MAX=3 that counts in the given Redis. */
async function replica(redis: Redis) {
  const g = await buildGateway({
    identity: identity.url,
    groups: groups.url,
    notifications: notifications.url,
    env: { RATE_LIMIT_MAX: '3', AUTH_RATE_LIMIT_MAX: '100' },
    rateLimitRedis: redis,
  });
  closers.push(() => g.close());
  return g;
}

function client(url: string) {
  const redis = new Redis(url, { connectTimeout: 300, maxRetriesPerRequest: 1 });
  redis.on('error', () => {}); // expected in the "down" case; the gateway's main.ts logs these
  closers.push(async () => redis.disconnect());
  return redis;
}

// A fresh address per run keeps counters from earlier runs in a shared Redis out of the way.
const someIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

describe.skipIf(!redisUrl)('rate limits shared through Redis', () => {
  it('two replicas count against one budget', async () => {
    const [a, b] = [await replica(client(redisUrl!)), await replica(client(redisUrl!))];
    const ip = someIp();
    const hit = (g: typeof a) => g.inject({ method: 'GET', url: '/api/groups', remoteAddress: ip });
    expect((await hit(a)).statusCode).toBe(200);
    expect((await hit(b)).statusCode).toBe(200);
    expect((await hit(a)).statusCode).toBe(200);
    // Per-process counters would allow 3 more on b; the shared budget of 3 is used up.
    const fourth = await hit(b);
    expect(fourth.statusCode).toBe(429);
    expect(fourth.json().error.code).toBe('RATE_LIMITED');
  });
});

describe('rate limits when Redis is unreachable', () => {
  it('lets requests through instead of failing the site', async () => {
    // Port 1 on loopback: nothing listens, so every Redis call fails fast.
    const g = await replica(client('redis://127.0.0.1:1'));
    const res = await g.inject({ method: 'GET', url: '/api/groups', remoteAddress: someIp() });
    expect(res.statusCode).toBe(200);
  });
});
