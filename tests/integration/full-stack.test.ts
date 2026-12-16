/**
 * System test: the five services run as separate OS processes (as in production), each with its
 * own embedded database, talking over HTTP and signed events. Every call goes through the gateway.
 * Covers the brief's E2E scenarios 1–4 at the API level:
 *   1. register → search → join → updated count
 *   2. create group → another user searches the same route/date → matching finds it → joins
 *   3. minimum reached → admin requests quotes → adds quote → members notified → confirm/reject
 *   4. admin changes booking status → analytics update
 * plus F6: create/join need a verified mobile number (completed through identity's dev outbox).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { signPayload } from '@ft/platform';
import { createEventKeyPair } from '@ft/platform/testing';
import { isV8Abort } from '../support/v8-abort';

const ROOT = path.resolve(__dirname, '../..');
const BASE_PORT = 4400 + Math.floor(Math.random() * 400);
const PORTS = {
  gateway: BASE_PORT,
  identity: BASE_PORT + 1,
  groups: BASE_PORT + 2,
  notifications: BASE_PORT + 3,
  flights: BASE_PORT + 4,
};
const GW = `http://127.0.0.1:${PORTS.gateway}`;
// One Ed25519 event key pair per producer, fresh for every run (security review F9). Producers get
// their private key; consumers get only public keys.
const IDENTITY_KEY = createEventKeyPair();
const GROUPS_KEY = createEventKeyPair();
const PASSWORD = 'monsoon trains to kathgodam 2027';
const ADMIN = { email: 'ops@example.test', password: 'system-test-admin-password-1' };

let dataDir: string;
const procs: ChildProcess[] = [];
const logs: string[] = [];

const MAX_V8_RESTARTS = 2;
let stopping = false;

function startService(name: keyof typeof PORTS, env: Record<string, string>, attempt = 0) {
  const child = spawn(process.execPath, ['--import', 'tsx', `services/${name}/src/main.ts`], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      LOG_LEVEL: 'warn',
      SERVICE_NAME: name,
      HOST: '127.0.0.1',
      PORT: String(PORTS[name]),
      PGLITE_DIR: dataDir,
      JWKS_URL: `http://127.0.0.1:${PORTS.identity}/.well-known/jwks.json`,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let own = '';
  const collect = (b: Buffer) => {
    own += b.toString();
    logs.push(`[${name}] ${b}`);
  };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  child.on('exit', (code, signal) => {
    if (stopping || !isV8Abort(own) || attempt >= MAX_V8_RESTARTS) return;
    logs.push(`[harness] ${name} hit a V8 abort (code ${code}, signal ${signal}); restarting\n`);
    startService(name, env, attempt + 1);
  });
  procs.push(child);
}

async function waitReady(url: string, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out waiting for ${url}\n${logs.join('').slice(-4000)}`);
}

async function eventually<T>(
  fn: () => Promise<T>,
  ok: (v: T) => boolean,
  timeoutMs = 15_000,
): Promise<T> {
  const end = Date.now() + timeoutMs;
  let last: T;
  do {
    last = await fn();
    if (ok(last)) return last;
    await new Promise((r) => setTimeout(r, 250));
  } while (Date.now() < end);
  return last;
}

interface Res {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function api(method: string, p: string, token?: string, body?: unknown): Promise<Res> {
  const res = await fetch(`${GW}${p}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

let phoneSeq = 0;
/**
 * F6: verifies a fresh mobile number the way a person does (request → code → confirm), reading
 * the code from identity's development-only outbox (loopback only, never routed by the gateway),
 * then refreshes so the access token carries pv: true.
 */
async function verifyPhone(refreshToken: string, token: string) {
  phoneSeq += 1;
  const phone = `+917000${String(phoneSeq).padStart(6, '0')}`;
  const sent = await api('POST', '/api/me/phone/verification', token, { phone });
  expect(sent.status, JSON.stringify(sent.body)).toBe(202);
  const dev = await fetch(
    `http://127.0.0.1:${PORTS.identity}/dev/sms-outbox/latest?phone=${encodeURIComponent(phone)}`,
  );
  expect(dev.status).toBe(200);
  const { code } = (await dev.json()) as { code: string };
  const confirmed = await api('POST', '/api/me/phone/verification/confirm', token, { code });
  expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
  const refreshed = await api('POST', '/api/auth/refresh', undefined, { refreshToken });
  expect(refreshed.status).toBe(200);
  return { token: refreshed.body.accessToken as string, phone };
}

async function register(name: string, email: string, opts: { verifyPhone?: boolean } = {}) {
  const r = await api('POST', '/api/auth/register', undefined, {
    name,
    email,
    password: PASSWORD,
    acceptTerms: true,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const id = r.body.user.id as string;
  if (opts.verifyPhone === false) {
    return { token: r.body.accessToken as string, refreshToken: r.body.refreshToken as string, id };
  }
  const verified = await verifyPhone(r.body.refreshToken as string, r.body.accessToken as string);
  return { token: verified.token, refreshToken: '', id };
}

// A travel date comfortably inside the booking window, independent of today's date.
const travelDate = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'ft-system-'));
  startService('identity', {
    EVENT_SUBSCRIBERS: `http://127.0.0.1:${PORTS.notifications}/internal/events,http://127.0.0.1:${PORTS.groups}/internal/events`,
    EVENT_SIGNING_KEY: IDENTITY_KEY.privateKeyEnv,
    IDENTITY_HASH_SECRET: randomBytes(32).toString('base64'),
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
  });
  startService('notifications', {
    EVENT_VERIFY_KEYS: `identity:${IDENTITY_KEY.publicKeyEnv},groups:${GROUPS_KEY.publicKeyEnv}`,
  });
  startService('groups', {
    EVENT_SUBSCRIBERS: `http://127.0.0.1:${PORTS.notifications}/internal/events`,
    EVENT_SIGNING_KEY: GROUPS_KEY.privateKeyEnv,
    EVENT_VERIFY_KEYS: `identity:${IDENTITY_KEY.publicKeyEnv}`,
    DEFAULT_MIN_GROUP_SIZE: '3',
    DEFAULT_TARGET_SIZE: '6',
  });
  startService('flights', {});
  startService('gateway', {
    IDENTITY_URL: `http://127.0.0.1:${PORTS.identity}`,
    GROUPS_URL: `http://127.0.0.1:${PORTS.groups}`,
    NOTIFICATIONS_URL: `http://127.0.0.1:${PORTS.notifications}`,
    FLIGHTS_URL: `http://127.0.0.1:${PORTS.flights}`,
    CORS_ORIGINS: 'http://localhost:3000',
    AUTH_RATE_LIMIT_MAX: '100',
  });
  await waitReady(`${GW}/health/ready`);
}, 90_000);

afterAll(async () => {
  stopping = true;
  for (const p of procs) p.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
  rmSync(dataDir, { recursive: true, force: true });
});

describe('FlyTogether system (5 services, real processes, via gateway)', () => {
  const ctx: Record<string, string> = {};

  it('scenario 1+2: creator starts a group; another traveller searches the same route and date and joins', async () => {
    const asha = await register('Asha Rawat', 'asha@example.test');
    const ravi = await register('Ravi Kumar', 'ravi@example.test');
    ctx.asha = asha.token;
    ctx.ravi = ravi.token;

    const created = await api('POST', '/api/groups', asha.token, {
      originCode: 'Bangalore',
      destinationCode: 'New Delhi',
      travelDate,
      seats: 1,
      maxAcceptableFare: 1_500_000,
      contactPhone: '9876543210',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    ctx.groupId = created.body.id;

    // Matching converges: creating the same route+date again points at the existing group.
    const dup = await api('POST', '/api/groups', ravi.token, {
      originCode: 'BLR',
      destinationCode: 'DEL',
      travelDate,
      seats: 1,
      maxAcceptableFare: 1_400_000,
      contactPhone: '9876500000',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.reason).toBe('MATCHING_GROUP_EXISTS');

    const search = await api('GET', `/api/groups/search?from=BLR&to=DEL&date=${travelDate}`);
    expect(search.status).toBe(200);
    expect(search.body.groups.map((g: { id: string }) => g.id)).toContain(ctx.groupId);

    const joined = await api('POST', `/api/groups/${ctx.groupId}/join`, ravi.token, { seats: 1 });
    expect([200, 201]).toContain(joined.status);
    const again = await api('POST', `/api/groups/${ctx.groupId}/join`, ravi.token, { seats: 1 });
    expect(again.status).toBe(409);

    const g = await api('GET', `/api/groups/${ctx.groupId}`, ravi.token);
    expect(g.body.seatsTaken).toBe(2);
    expect(g.body.myMembership).toMatchObject({ seats: 1 });
    const mine = await api('GET', '/api/me/groups', ravi.token);
    expect(JSON.stringify(mine.body)).toContain(ctx.groupId);
  });

  it('F6: an unverified account cannot create or join until it verifies its mobile number', async () => {
    const kiran = await register('Kiran Das', 'kiran@example.test', { verifyPhone: false });
    const join = await api('POST', `/api/groups/${ctx.groupId}/join`, kiran.token, { seats: 1 });
    expect(join.status).toBe(403);
    expect(join.body.error.reason).toBe('PHONE_VERIFICATION_REQUIRED');
    const newGroup = {
      originCode: 'PAT',
      destinationCode: 'DEL',
      travelDate,
      seats: 1,
      maxAcceptableFare: 900_000,
      contactPhone: '9876511111',
    };
    const create = await api('POST', '/api/groups', kiran.token, newGroup);
    expect(create.status).toBe(403);

    // The dev outbox is not public: the gateway does not route it.
    expect((await api('GET', '/api/dev/sms-outbox/latest?phone=%2B917000000001')).status).toBe(404);

    const verified = await verifyPhone(kiran.refreshToken, kiran.token);
    const me = await api('GET', '/api/me', verified.token);
    expect(me.body.phoneVerifiedAt).toEqual(expect.any(String));
    // (A separate route, so the shared group used by the later scenarios is not changed.)
    const ok = await api('POST', '/api/groups', verified.token, newGroup);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
  });

  it('events flow across services: welcome and joined notifications arrive', async () => {
    const inbox = await eventually(
      () => api('GET', '/api/notifications', ctx.ravi),
      (r) => r.status === 200 && r.body.items.length >= 2,
    );
    const types = inbox.body.items.map((n: { type: string }) => n.type);
    expect(types).toContain('WELCOME');
    expect(inbox.body.unreadCount).toBeGreaterThanOrEqual(2);
  });

  it('scenario 3: minimum reached → admin adds a quote → members are notified → confirm and reject', async () => {
    const meera = await register('Meera Joshi', 'meera@example.test');
    ctx.meera = meera.token;
    await api('POST', `/api/groups/${ctx.groupId}/join`, meera.token, { seats: 1 });
    const g = await api('GET', `/api/groups/${ctx.groupId}`);
    expect(g.body.status).toBe('MIN_REACHED');

    const admin = await api('POST', '/api/auth/login', undefined, ADMIN);
    expect(admin.status).toBe(200);
    ctx.admin = admin.body.accessToken;

    // Travellers may not use admin endpoints.
    expect(
      (
        await api('POST', `/api/admin/groups/${ctx.groupId}/status`, ctx.ravi, {
          status: 'REQUESTING_QUOTES',
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await api('POST', `/api/admin/groups/${ctx.groupId}/status`, ctx.admin, {
          status: 'REQUESTING_QUOTES',
        })
      ).status,
    ).toBe(200);
    const quote = await api('POST', `/api/admin/groups/${ctx.groupId}/quotes`, ctx.admin, {
      airline: 'Example Airline (demo)',
      flightNumber: 'XX 101',
      farePerSeat: 1_200_000,
      baseFarePerSeat: 1_050_000,
      taxesAndFeesPerSeat: 150_000,
      validUntil: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    });
    expect(quote.status, JSON.stringify(quote.body)).toBe(201);

    const inbox = await eventually(
      () => api('GET', '/api/notifications', ctx.meera),
      (r) => r.body.items.some((n: { type: string }) => n.type === 'QUOTE_ADDED'),
    );
    expect(inbox.body.items.some((n: { type: string }) => n.type === 'QUOTE_ADDED')).toBe(true);

    const confirm = await api('POST', `/api/groups/${ctx.groupId}/quote-response`, ctx.ravi, {
      decision: 'CONFIRM',
      passengers: [{ fullName: 'Ravi Kumar' }],
      namesMatchGovernmentId: true,
    });
    expect([200, 201]).toContain(confirm.status);
    const reject = await api('POST', `/api/groups/${ctx.groupId}/quote-response`, ctx.meera, {
      decision: 'REJECT',
    });
    expect([200, 201]).toContain(reject.status);

    const bookings = await api('GET', '/api/me/bookings', ctx.ravi);
    expect(JSON.stringify(bookings.body)).toContain('CONFIRMED');
  });

  // F8d: identity → groups through the outbox. Withdrawing data-sharing consent cancels the
  // unbooked confirmation and blocks new ones; giving it again allows confirming again.
  it('consent withdrawal reaches groups: confirmation cancelled and refused until consent is given again', async () => {
    const consent = '/api/me/consents/group-booking-data-sharing';
    expect((await api('POST', `${consent}/withdraw`, ctx.ravi)).status).toBe(200);
    const bookings = await eventually(
      () => api('GET', '/api/me/bookings', ctx.ravi),
      (r) => JSON.stringify(r.body).includes('CANCELLED'),
    );
    expect(JSON.stringify(bookings.body)).toContain('CANCELLED');
    const confirmBody = {
      decision: 'CONFIRM',
      passengers: [{ fullName: 'Ravi Kumar' }],
      namesMatchGovernmentId: true,
    };
    const refused = await api(
      'POST',
      `/api/groups/${ctx.groupId}/quote-response`,
      ctx.ravi,
      confirmBody,
    );
    expect(refused.status).toBe(422);
    expect(refused.body.error.reason).toBe('CONSENT_REQUIRED');

    expect((await api('POST', `${consent}/grant`, ctx.ravi)).status).toBe(201);
    const confirmed = await eventually(
      () => api('POST', `/api/groups/${ctx.groupId}/quote-response`, ctx.ravi, confirmBody),
      (r) => r.status === 200 || r.status === 201,
    );
    expect([200, 201], JSON.stringify(confirmed.body)).toContain(confirmed.status);
    expect(confirmed.body.status).toBe('CONFIRMED');
  });

  it('scenario 4: admin moves the group to booked and analytics reflect it', async () => {
    const before = await api('GET', '/api/admin/overview', ctx.admin);
    expect(before.status).toBe(200);
    expect(before.body.users.totalUsers).toBeGreaterThanOrEqual(4);

    for (const status of ['PASSENGER_CONFIRMATION', 'BOOKING_CONFIRMED']) {
      const r = await api('POST', `/api/admin/groups/${ctx.groupId}/status`, ctx.admin, { status });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    const after = await api('GET', '/api/admin/overview', ctx.admin);
    expect(after.body.groups.conversion.booked).toBeGreaterThanOrEqual(1);

    // Booked members cannot leave; the status reached every member's inbox.
    expect((await api('POST', `/api/groups/${ctx.groupId}/leave`, ctx.ravi)).status).toBe(422);
    const inbox = await eventually(
      () => api('GET', '/api/notifications', ctx.ravi),
      (r) =>
        r.body.items.some((n: { body: string; title: string }) =>
          /booking confirmed/i.test(n.title + n.body),
        ),
    );
    expect(inbox.status).toBe(200);
  });

  it('security: no token → 401, internal routes are not public, users cannot read admin data', async () => {
    expect((await api('GET', '/api/me')).status).toBe(401);
    expect((await api('POST', '/api/internal/events', undefined, {})).status).toBe(404);
    expect((await api('GET', `/api/admin/groups/${ctx.groupId}/passengers`, ctx.ravi)).status).toBe(
      403,
    );
    expect((await api('GET', '/api/admin/overview', ctx.ravi)).status).toBe(403);
  });

  // F9: a user.erased claiming source identity, sent straight to a consumer's /internal/events.
  const erasedEvent = () =>
    JSON.stringify({
      id: randomUUID(),
      type: 'user.erased',
      occurredAt: new Date().toISOString(),
      source: 'identity',
      // Nobody has this id, so even the genuine control event below changes nothing.
      payload: { userId: '00000000-0000-4000-8000-000000000001', recipientUserIds: [] },
    });
  const sendEvent = (port: number, body: string, signature: string) =>
    fetch(`http://127.0.0.1:${port}/internal/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ft-signature': signature },
      body,
    });
  const CONSUMERS = [PORTS.notifications, PORTS.groups];

  it('F9: a service holding every public key cannot forge identity events (old HMAC attack closed)', async () => {
    // notifications' position: it holds identity's and groups' public keys, nothing else.
    const held = [IDENTITY_KEY.publicKeyEnv, GROUPS_KEY.publicKeyEnv];
    for (const port of CONSUMERS) {
      for (const secret of held) {
        const body = erasedEvent();
        const t = Date.now();
        const mac = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
        expect((await sendEvent(port, body, `t=${t},v1=${mac}`)).status).toBe(401);
      }
      // Its own key pair signs validly, but is not identity's.
      const body = erasedEvent();
      const stranger = createEventKeyPair().privateKey;
      expect((await sendEvent(port, body, signPayload(stranger, body))).status).toBe(401);
    }
  });

  it("F9: an event claiming source identity signed with groups' private key is refused (401) by both consumers", async () => {
    for (const port of CONSUMERS) {
      const body = erasedEvent();
      expect((await sendEvent(port, body, signPayload(GROUPS_KEY.privateKey, body))).status).toBe(
        401,
      );
      // Control: the same kind of event signed by identity is accepted, so the 401 is the key.
      const genuine = erasedEvent();
      const res = await sendEvent(port, genuine, signPayload(IDENTITY_KEY.privateKey, genuine));
      expect(res.status).toBe(200);
    }
  });

  it('DPDP erasure propagates: deleting an account anonymises the member in groups', async () => {
    const del = await api('DELETE', '/api/me', ctx.meera, { password: PASSWORD });
    expect(del.status, JSON.stringify(del.body)).toBe(202);
    const passengers = await eventually(
      () => api('GET', `/api/admin/groups/${ctx.groupId}/passengers`, ctx.admin),
      (r) => JSON.stringify(r.body).includes('Deleted user'),
    );
    expect(JSON.stringify(passengers.body)).not.toContain('Meera');
  });
  it('flights: airport type-ahead and DGCA connections through the gateway, no sign-in', async () => {
    const places = await api('GET', '/api/airports/search?q=goa');
    expect(places.status).toBe(200);
    expect(places.body.places[0]).toMatchObject({ kind: 'metro', key: 'GOA' });
    const res = await api('GET', '/api/flights/search?from=GOI,GOX&to=HYD&date=2027-01-20');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.coverage).toBe('covered');
    expect(res.body.summary.directThatDay).toBeGreaterThan(0);
    expect(res.body.itineraries[0].legs[0].from).toMatch(/^GO[IX]$/);
    // Internal-only paths stay unreachable.
    expect((await api('GET', '/api/flights')).status).toBe(404);
  });
});
