#!/usr/bin/env node
/**
 * All-in-one launcher for small hosts (Render's free web service): one container runs identity,
 * groups, notifications and flights on 127.0.0.1 and only the gateway on the public $PORT.
 *
 * Why one container: Render's free web services cannot receive private-network traffic, so four
 * separate services would all have to be public. Identity trusts X-Forwarded-For (TRUST_PROXY)
 * and must be reachable only through the gateway (docs/DEPLOYMENT_GUIDE.md §1). Here the three
 * internal services listen on loopback, which keeps that rule. This is a demo topology: one
 * instance, no horizontal scaling. Production runs the five images separately (guide §6).
 *
 * Secrets: the host stores one random FT_MASTER_SECRET. Every key and secret the services need
 * is derived from it with HKDF-SHA256, one label each, so they are stable across restarts and
 * no key material is ever typed, copied or committed. Rotating FT_MASTER_SECRET rotates them all
 * (everyone is signed out; consent IP hashes start a new series).
 *
 * Databases: DATABASE_URL points at one Postgres server (e.g. Neon). Each service gets its own
 * database on it (ft_identity, ft_groups, ft_notifications), created on first boot.
 *
 * If any service exits, the launcher stops the rest and exits non-zero so the host restarts it.
 */
import { spawn } from 'node:child_process';
import { createPrivateKey, createPublicKey, hkdfSync } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const INTERNAL_PORTS = Object.freeze({
  identity: 14001,
  groups: 14002,
  notifications: 14003,
  flights: 14004,
});
export const DATABASES = Object.freeze({
  identity: 'ft_identity',
  groups: 'ft_groups',
  notifications: 'ft_notifications',
});
const HKDF_SALT = 'flytogether/all-in-one/v1';
/** PKCS8 DER prefix for an Ed25519 private key; the 32-byte seed follows (RFC 8410). */
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

function derive(master, label) {
  return Buffer.from(hkdfSync('sha256', master, HKDF_SALT, label, 32));
}

function ed25519(master, label) {
  const key = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, derive(master, label)]),
    format: 'der',
    type: 'pkcs8',
  });
  return {
    pem: key.export({ format: 'pem', type: 'pkcs8' }).toString(),
    privateB64: key.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    publicB64: createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64'),
  };
}

/** Every secret the services need, derived from one master secret (one HKDF label each). */
export function deriveSecrets(master) {
  if (typeof master !== 'string' || master.length < 32) {
    throw new Error('FT_MASTER_SECRET must be a random value of at least 32 characters');
  }
  const identityEvent = ed25519(master, 'identity-event-key');
  const groupsEvent = ed25519(master, 'groups-event-key');
  return {
    jwtPrivateKeyPem: ed25519(master, 'jwt-key').pem,
    identityEventPrivate: identityEvent.privateB64,
    identityEventPublic: identityEvent.publicB64,
    groupsEventPrivate: groupsEvent.privateB64,
    groupsEventPublic: groupsEvent.publicB64,
    identityHashSecret: derive(master, 'identity-hash-secret').toString('base64url'),
    phoneOtpSecret: derive(master, 'phone-otp-secret').toString('base64url'),
  };
}

/**
 * The same server URL pointed at another database. `channel_binding` (added by Neon's copy
 * button) is dropped: node-postgres would send it to the server as a startup parameter.
 */
export function databaseUrl(serverUrl, database) {
  const url = new URL(serverUrl);
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must be a postgres:// URL');
  }
  url.pathname = `/${database}`;
  url.searchParams.delete('channel_binding');
  return url.toString();
}

const local = (port) => `http://127.0.0.1:${port}`;

/** Passed to every service. Nothing else from the launcher's environment leaks into a child. */
const COMMON = ['NODE_ENV', 'LOG_LEVEL', 'PATH', 'HOME', 'TZ', 'NODE_OPTIONS'];
/** Optional settings each service may take from the host, by service (least privilege). */
export const PASSTHROUGH = Object.freeze({
  identity: [
    'PUBLIC_DEMO',
    'ADMIN_EMAIL',
    'ADMIN_PASSWORD',
    'ACCESS_TOKEN_TTL_SECONDS',
    'REFRESH_TOKEN_TTL_DAYS',
    'PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY',
    'POLICY_VERSION',
  ],
  groups: [
    'PLATFORM_FEE_PER_SEAT_PAISE',
    'FEE_TAX_BPS',
    'REQUIRE_PHONE_VERIFICATION',
    'MAX_ACTIVE_GROUPS_PER_USER',
  ],
  notifications: ['NOTIFY_EMAIL_LOG', 'NOTIFY_SMS_LOG'],
  flights: [
    'SEARCH_CACHE_SIZE',
    'PUBLIC_CACHE_SECONDS',
    'SERPAPI_API_KEY',
    'FARE_CACHE_MINUTES',
    'FARE_DAILY_LIMIT',
    'FARE_SEARCH_RESERVE',
  ],
  gateway: [
    'CORS_ORIGINS',
    'EDGE_PROXY_SECRET',
    'TRUST_PROXY',
    'RATE_LIMIT_MAX',
    'AUTH_RATE_LIMIT_MAX',
    'UPSTREAM_TIMEOUT_MS',
    'REDIS_URL',
  ],
});

function pick(env, names) {
  const out = {};
  for (const n of names) if (env[n] !== undefined && env[n] !== '') out[n] = env[n];
  return out;
}

/** Environment for each service process (on top of the launcher's own environment). */
export function serviceEnvs(env) {
  const s = deriveSecrets(env.FT_MASTER_SECRET);
  const server = env.DATABASE_URL;
  // Without DATABASE_URL (local runs only; production refuses) each service gets its own PGlite.
  const pgliteRoot = env.PGLITE_ROOT ?? '.data-all-in-one';
  const db = (name) =>
    server
      ? { DATABASE_URL: databaseUrl(server, DATABASES[name]) }
      : { PGLITE_DIR: `${pgliteRoot}/${name}` };
  const { identity, groups, notifications, flights } = INTERNAL_PORTS;
  const jwks = `${local(identity)}/.well-known/jwks.json`;
  const internal = { HOST: '127.0.0.1', JWKS_URL: jwks };
  const own = (name) => ({ ...pick(env, COMMON), ...pick(env, PASSTHROUGH[name]) });
  return {
    identity: {
      ...own('identity'),
      ...internal,
      SERVICE_NAME: 'identity',
      PORT: String(identity),
      ...db('identity'),
      // Safe only because identity is reachable from the gateway alone (loopback).
      TRUST_PROXY: 'true',
      JWT_PRIVATE_KEY: s.jwtPrivateKeyPem,
      EVENT_SIGNING_KEY: s.identityEventPrivate,
      IDENTITY_HASH_SECRET: s.identityHashSecret,
      PHONE_OTP_SECRET: s.phoneOtpSecret,
      // The per-IP daily cap guards against SMS pumping (F6). A public demo sends no SMS, and its
      // seed verifies 50 demo numbers from 127.0.0.1, so the cap is raised there unless set.
      ...(env.PUBLIC_DEMO === 'true' && !env.PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY
        ? { PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY: '1000' }
        : {}),
      EVENT_SUBSCRIBERS: `${local(notifications)}/internal/events,${local(groups)}/internal/events`,
    },
    groups: {
      ...own('groups'),
      ...internal,
      SERVICE_NAME: 'groups',
      PORT: String(groups),
      ...db('groups'),
      EVENT_SIGNING_KEY: s.groupsEventPrivate,
      EVENT_VERIFY_KEYS: `identity:${s.identityEventPublic}`,
      EVENT_SUBSCRIBERS: `${local(notifications)}/internal/events`,
    },
    notifications: {
      ...own('notifications'),
      ...internal,
      SERVICE_NAME: 'notifications',
      PORT: String(notifications),
      ...db('notifications'),
      EVENT_VERIFY_KEYS: `identity:${s.identityEventPublic},groups:${s.groupsEventPublic}`,
    },
    // Read-only reference data in memory: no database, no keys.
    flights: {
      ...own('flights'),
      HOST: '127.0.0.1',
      SERVICE_NAME: 'flights',
      PORT: String(flights),
    },
    gateway: {
      ...own('gateway'),
      SERVICE_NAME: 'gateway',
      HOST: '0.0.0.0',
      PORT: env.PORT ?? '4000',
      IDENTITY_URL: local(identity),
      GROUPS_URL: local(groups),
      NOTIFICATIONS_URL: local(notifications),
      FLIGHTS_URL: local(flights),
      JWKS_URL: jwks,
    },
  };
}

/** Creates the per-service databases on the server if they do not exist yet. */
async function ensureDatabases(serverUrl) {
  const { default: pg } = await import('pg');
  // Connects to the database named in DATABASE_URL (Neon: neondb) to create the others.
  const url = new URL(serverUrl);
  url.searchParams.delete('channel_binding');
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    for (const name of Object.values(DATABASES)) {
      const found = await client.query('select 1 from pg_database where datname = $1', [name]);
      if (found.rowCount === 0) {
        // Identifiers cannot be bound parameters; the names are the fixed constants above.
        await client.query(`create database "${name}"`);
        console.log(`[launcher] created database ${name}`);
      }
    }
  } finally {
    await client.end();
  }
}

async function waitForLive(name, port, child, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${name} exited during start-up`);
    try {
      const res = await fetch(`${local(port)}/health/live`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${name} did not become live within ${timeoutMs / 1000}s`);
}

async function main() {
  const env = process.env;
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production');
  }
  const envs = serviceEnvs(env);
  if (env.DATABASE_URL) await ensureDatabases(env.DATABASE_URL);

  const children = new Map();
  let stopping = false;
  const stopAll = (code) => {
    if (stopping) return;
    stopping = true;
    for (const child of children.values()) child.kill('SIGTERM');
    setTimeout(() => process.exit(code), 10_000).unref();
    Promise.all(
      [...children.values()].map(
        (c) => new Promise((r) => (c.exitCode !== null ? r() : c.once('exit', r))),
      ),
    ).then(() => process.exit(code));
  };
  process.on('SIGTERM', () => stopAll(0));
  process.on('SIGINT', () => stopAll(0));

  const start = (name) => {
    // A heap cap per service keeps five processes inside a small instance (Render free: 512 MB).
    const heap = `--max-old-space-size=${env.SERVICE_HEAP_MB ?? '96'}`;
    const child = spawn(process.execPath, [heap, `services/${name}/dist/main.js`], {
      env: envs[name],
      stdio: 'inherit',
    });
    child.on('exit', (code, signal) => {
      if (stopping) return;
      console.error(`[launcher] ${name} exited (${signal ?? code}); stopping the others`);
      stopAll(1);
    });
    children.set(name, child);
    return child;
  };

  // Identity first: the others fetch its JWKS. Groups before notifications is not required.
  for (const name of ['identity', 'groups', 'notifications', 'flights']) {
    await waitForLive(name, INTERNAL_PORTS[name], start(name));
  }
  start('gateway');
  console.log(`[launcher] all services started; gateway on port ${envs.gateway.PORT}`);
  if (env.PUBLIC_DEMO === 'true') seedDemo(env);
}

/**
 * Public demo only: loads the clearly labelled demo groups once (scripts/seed.mjs does nothing
 * when they exist). A failure is logged and leaves the site running without them.
 */
function seedDemo(env) {
  const seed = spawn(process.execPath, ['scripts/seed.mjs'], {
    env: {
      ...pick(env, ['PATH', 'HOME', 'ADMIN_EMAIL', 'ADMIN_PASSWORD']),
      IDENTITY_URL: local(INTERNAL_PORTS.identity),
      GROUPS_URL: local(INTERNAL_PORTS.groups),
    },
    stdio: 'inherit',
  });
  seed.on('exit', (code) => {
    if (code !== 0) console.error(`[launcher] demo seed failed (exit ${code}); site stays up`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`[launcher] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
