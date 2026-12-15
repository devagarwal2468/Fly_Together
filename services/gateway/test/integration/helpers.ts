import Fastify, { type FastifyInstance } from 'fastify';
import type { AddressInfo } from 'node:net';
import type { Redis } from 'ioredis';
import { generateKeyPair } from 'jose';
import { createLocalVerifier, createTokenIssuer, type TokenVerifier } from '@ft/platform';
import { silentLogger } from '@ft/platform/testing';
import { buildApp } from '../../src/app';
import { loadGatewayConfig } from '../../src/config';

export interface UpstreamCall {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export interface FakeUpstream {
  name: string;
  url: string;
  calls: UpstreamCall[];
  app: FastifyInstance;
  close: () => Promise<void>;
}

/** A tiny upstream that records each request and echoes it back. */
export async function startUpstream(
  name: string,
  setup?: (app: FastifyInstance, calls: UpstreamCall[]) => void,
): Promise<FakeUpstream> {
  const app = Fastify();
  const calls: UpstreamCall[] = [];
  app.get('/health/live', async () => ({ status: 'ok', service: name }));
  setup?.(app, calls);
  app.all('/*', async (req, reply) => {
    const call = { method: req.method, url: req.url, headers: req.headers, body: req.body };
    calls.push(call);
    reply.header('x-upstream', name);
    return { upstream: name, ...call };
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.server.address() as AddressInfo;
  return { name, url: `http://127.0.0.1:${port}`, calls, app, close: () => app.close() };
}

/** A URL nothing listens on (bound once, then released). */
export async function deadUrl(): Promise<string> {
  const app = Fastify();
  await app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.server.address() as AddressInfo;
  await app.close();
  return `http://127.0.0.1:${port}`;
}

export async function testTokens() {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA');
  const issuer = createTokenIssuer({ privateKey, kid: 'test', ttlSeconds: 900 });
  const verifyToken = createLocalVerifier(publicKey);
  const tokenFor = async (sub: string, role: 'USER' | 'ADMIN') =>
    (await issuer.issue({ sub, role, name: sub })).token;
  return { verifyToken, tokenFor };
}

export async function buildGateway(opts: {
  identity: string;
  groups: string;
  notifications: string;
  /** Defaults to the notifications fake: most tests never call the flights routes. */
  flights?: string;
  env?: Record<string, string>;
  verifyToken?: TokenVerifier;
  rateLimitRedis?: Redis;
}) {
  const config = loadGatewayConfig({
    NODE_ENV: 'test',
    IDENTITY_URL: opts.identity,
    GROUPS_URL: opts.groups,
    NOTIFICATIONS_URL: opts.notifications,
    FLIGHTS_URL: opts.flights ?? opts.notifications,
    JWKS_URL: `${opts.identity}/.well-known/jwks.json`,
    CORS_ORIGINS: 'http://localhost:3000',
    ...opts.env,
  });
  const verifyToken =
    opts.verifyToken ??
    (async () => {
      throw new Error('no tokens in this test');
    });
  const app = await buildApp({
    config,
    logger: silentLogger(),
    verifyToken,
    ...(opts.rateLimitRedis ? { rateLimitRedis: opts.rateLimitRedis } : {}),
  });
  await app.ready();
  return app;
}
