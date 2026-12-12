#!/usr/bin/env node
// Starts the whole stack for local development: 4 services + web, with dev-only defaults.
// Usage: npm run dev            (Ctrl+C stops everything)
import { spawn } from 'node:child_process';

const DEV_SECRET = 'dev-only-event-secret-not-for-production-use-0001';
const common = {
  NODE_ENV: 'development',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'info',
  PGLITE_DIR: process.env.PGLITE_DIR ?? '.data',
  EVENT_SIGNING_SECRET: process.env.EVENT_SIGNING_SECRET ?? DEV_SECRET,
  JWKS_URL: 'http://127.0.0.1:4001/.well-known/jwks.json',
};
const notificationsUrl = 'http://127.0.0.1:4003/internal/events';

const procs = [
  ['identity', '33', { SERVICE_NAME: 'identity', PORT: '4001', EVENT_SUBSCRIBERS: notificationsUrl,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL ?? 'admin@flytogether.local',
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD ?? 'dev-admin-password-change-me' }],
  ['notifications', '35', { SERVICE_NAME: 'notifications', PORT: '4003' }],
  ['groups', '32', { SERVICE_NAME: 'groups', PORT: '4002', EVENT_SUBSCRIBERS: notificationsUrl }],
  ['gateway', '36', { SERVICE_NAME: 'gateway', PORT: '4000', IDENTITY_URL: 'http://127.0.0.1:4001',
    GROUPS_URL: 'http://127.0.0.1:4002', NOTIFICATIONS_URL: 'http://127.0.0.1:4003',
    CORS_ORIGINS: 'http://localhost:3000' }],
  ['web', '34', { GATEWAY_URL: 'http://127.0.0.1:4000' }],
];

const children = [];
for (const [name, color, env] of procs) {
  const workspace = name === 'web' ? '@ft/web' : `@ft/${name}-service`;
  const child = spawn('npm', ['run', 'dev', '-w', workspace], {
    env: { ...process.env, ...common, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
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
  for (const c of children) c.kill('SIGTERM');
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
