#!/usr/bin/env node
// Starts the whole stack for local development: 4 services + web, with dev-only defaults.
// Usage: npm run dev            (Ctrl+C stops everything)
//        npm run dev -- --api   (backend only, no web)
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

// Optional provider keys from the git-ignored .env at the repo root. Each goes only to the service
// that uses it (never to every process); values are never printed.
const dotenv = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
const pick = (...names) =>
  Object.fromEntries(
    names.filter((n) => dotenv[n] || process.env[n]).map((n) => [n, dotenv[n] ?? process.env[n]]),
  );

// One Ed25519 event key pair per producer (security review F9), fresh at every start: no event
// key is committed. Producers get their private key, consumers only public keys (base64 DER).
const eventKeyPair = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    private: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    public: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  };
};
const IDENTITY_KEY = eventKeyPair();
const GROUPS_KEY = eventKeyPair();
const common = {
  NODE_ENV: 'development',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'info',
  PGLITE_DIR: process.env.PGLITE_DIR ?? '.data',
  // Services are only reached through the gateway and web on this machine: never listen on the LAN.
  HOST: process.env.HOST ?? '127.0.0.1',
  JWKS_URL: 'http://127.0.0.1:4001/.well-known/jwks.json',
};
const notificationsUrl = 'http://127.0.0.1:4003/internal/events';
const groupsUrl = 'http://127.0.0.1:4002/internal/events';

const only = process.argv.includes('--api')
  ? ['identity', 'notifications', 'groups', 'flights', 'gateway']
  : null;
const procs = [
  [
    'identity',
    '33',
    {
      SERVICE_NAME: 'identity',
      TRUST_PROXY: 'true', // only reachable via the gateway, which sanitises X-Forwarded-For
      PORT: '4001',
      EVENT_SIGNING_KEY: IDENTITY_KEY.private,
      EVENT_SUBSCRIBERS: `${notificationsUrl},${groupsUrl}`,
      ADMIN_EMAIL: process.env.ADMIN_EMAIL ?? 'admin@flytogether.local',
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? 'ops console dev only 2027',
      // Seed and E2E verify many phones from 127.0.0.1 (production default: 30 a day per IP).
      PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY: '1000',
    },
  ],
  [
    'notifications',
    '35',
    {
      SERVICE_NAME: 'notifications',
      PORT: '4003',
      EVENT_VERIFY_KEYS: `identity:${IDENTITY_KEY.public},groups:${GROUPS_KEY.public}`,
    },
  ],
  [
    'groups',
    '32',
    {
      SERVICE_NAME: 'groups',
      PORT: '4002',
      EVENT_SUBSCRIBERS: notificationsUrl,
      EVENT_SIGNING_KEY: GROUPS_KEY.private,
      EVENT_VERIFY_KEYS: `identity:${IDENTITY_KEY.public}`,
    },
  ],
  [
    'flights',
    '31',
    {
      SERVICE_NAME: 'flights',
      PORT: '4004',
      // Fetched fares survive restarts in the git-ignored .data folder: the free quota is small.
      FARE_CACHE_FILE: process.env.FARE_CACHE_FILE ?? '.data/fare-cache.json',
      ...pick('SERPAPI_API_KEY', 'FARE_CACHE_MINUTES', 'FARE_DAILY_LIMIT', 'FARE_SEARCH_RESERVE'),
    },
  ],
  [
    'gateway',
    '36',
    {
      SERVICE_NAME: 'gateway',
      PORT: '4000',
      IDENTITY_URL: 'http://127.0.0.1:4001',
      GROUPS_URL: 'http://127.0.0.1:4002',
      NOTIFICATIONS_URL: 'http://127.0.0.1:4003',
      FLIGHTS_URL: 'http://127.0.0.1:4004',
      CORS_ORIGINS: 'http://localhost:3000',
      // The web BFF on this machine forwards each visitor's IP; trust only loopback to send it.
      TRUST_PROXY: 'loopback',
    },
  ],
  ['web', '34', { GATEWAY_URL: 'http://127.0.0.1:4000' }],
];

const children = [];
for (const [name, color, env] of procs.filter(([n]) => !only || only.includes(n))) {
  const workspace = name === 'web' ? '@ft/web' : `@ft/${name}-service`;
  const child = spawn('npm', ['run', 'dev', '-w', workspace], {
    env: { ...process.env, ...common, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // own process group, so stopping also stops tsx/next children
  });
  const tag = `\x1b[${color}m${name.padEnd(13)}\x1b[0m│ `;
  const pipe = (stream, out) =>
    stream.on('data', (buf) => {
      for (const line of buf.toString().split('\n')) if (line.trim()) out.write(tag + line + '\n');
    });
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => process.stdout.write(`${tag}exited with code ${code}\n`));
  children.push(child);
}

const stop = () => {
  for (const c of children) {
    try {
      process.kill(-c.pid, 'SIGTERM');
    } catch {
      /* already exited */
    }
  }
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', stop);
process.on('SIGHUP', stop);
process.on('SIGTERM', stop);
