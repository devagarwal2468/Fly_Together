// k6 concurrency test: many distinct users try to join the same group at once.
// Verifies the platform never oversells seats under real concurrency.
// Setup creates N users and one group; each VU joins once. Afterwards the group must
// show seatsTaken <= targetSize and every non-201 response must be a clean 409/422.
// Creating or joining needs a verified mobile number (F6), so setup verifies every user through
// identity's development-only SMS outbox (loopback only; run the stack with npm run dev).
// Run: k6 run -e BASE_URL=http://localhost:4000 -e USERS=60 tests/performance/join-race.js
import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';

const BASE = __ENV.BASE_URL || 'http://localhost:4000';
const IDENTITY = __ENV.IDENTITY_URL || 'http://localhost:4001';
const USERS = Number(__ENV.USERS || 60);
const json = { headers: { 'content-type': 'application/json' } };
const auth = (t) => ({
  headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
});

export const options = {
  scenarios: {
    race: { executor: 'per-vu-iterations', vus: USERS, iterations: 1, maxDuration: '2m' },
  },
  thresholds: { checks: ['rate==1.0'] },
};

// Names may only contain letters, so encode the index as letters (0 → a, 27 → bb...).
const letters = (i) => String.fromCharCode(97 + (i % 26)).repeat(1 + Math.floor(i / 26));

function register(i, run) {
  const res = http.post(
    `${BASE}/api/auth/register`,
    JSON.stringify({
      name: `Load Tester ${letters(i)}`,
      email: `load-${run}-${i}@example.test`,
      password: `load-test-password-${run}-${i}`,
      acceptTerms: true,
    }),
    json,
  );
  if (res.status !== 201) throw new Error(`register failed ${res.status} ${res.body}`);
  return verifyPhone(res.json('accessToken'), res.json('refreshToken'), mobileFor(i, run));
}

/** A distinct Indian mobile per user and run (verified numbers are unique across accounts). */
const mobileFor = (i, run) => `9${String(run % 1e6).padStart(6, '0')}${String(i).padStart(3, '0')}`;

/** Sends a code, reads it from the dev outbox, confirms, and returns a token with pv: true. */
function verifyPhone(accessToken, refreshToken, phone) {
  const sent = http.post(
    `${BASE}/api/me/phone/verification`,
    JSON.stringify({ phone }),
    auth(accessToken),
  );
  if (sent.status !== 202) throw new Error(`phone code failed ${sent.status} ${sent.body}`);
  const dev = http.get(`${IDENTITY}/dev/sms-outbox/latest?phone=${encodeURIComponent(phone)}`);
  if (dev.status !== 200) throw new Error(`dev SMS outbox unavailable (${dev.status})`);
  const ok = http.post(
    `${BASE}/api/me/phone/verification/confirm`,
    JSON.stringify({ code: dev.json('code') }),
    auth(accessToken),
  );
  if (ok.status !== 200) throw new Error(`phone confirm failed ${ok.status} ${ok.body}`);
  const refreshed = http.post(`${BASE}/api/auth/refresh`, JSON.stringify({ refreshToken }), json);
  if (refreshed.status !== 200) throw new Error(`refresh failed ${refreshed.status}`);
  return refreshed.json('accessToken');
}

export function setup() {
  const run = Date.now();
  const tokens = [];
  for (let i = 0; i < USERS + 1; i++) tokens.push(register(i, run));
  // Random far-future date keeps runs independent of each other.
  const day = 100 + Math.floor(Math.random() * 150);
  const d = new Date(Date.now() + day * 86400000).toISOString().slice(0, 10);
  const created = http.post(
    `${BASE}/api/groups`,
    JSON.stringify({
      originCode: 'IXR',
      destinationCode: 'IXB',
      travelDate: d,
      seats: 1,
      maxAcceptableFare: 900000,
      contactPhone: '9876543210',
    }),
    auth(tokens[0]),
  );
  if (created.status !== 201) throw new Error(`create failed ${created.status} ${created.body}`);
  return { groupId: created.json('id'), tokens: tokens.slice(1), creator: tokens[0] };
}

export default function (data) {
  const token = data.tokens[exec.vu.idInTest - 1];
  const res = http.post(
    `${BASE}/api/groups/${data.groupId}/join`,
    JSON.stringify({ seats: 1 }),
    auth(token),
  );
  check(res, {
    'join is 200 or a clean refusal (409/422)': (r) => [200, 409, 422].includes(r.status),
  });
}

export function teardown(data) {
  const g = http.get(`${BASE}/api/groups/${data.groupId}`, auth(data.creator)).json();
  check(g, { 'never oversold': (x) => x.seatsTaken <= x.targetSize });
  console.log(`seatsTaken=${g.seatsTaken} targetSize=${g.targetSize} status=${g.status}`);
}
