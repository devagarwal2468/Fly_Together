# Testing guide

FlyTogether is built test-first: write the failing test, watch it fail for the expected reason, implement,
rerun, refactor. This guide explains each test level, how to run it, and what it proves (and does not).

## Quick reference

| Command                                                     | What runs                                                                                             | Needs              |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------ |
| `npm run test:unit`                                         | Pure logic, service layers with fakes, HTTP plumbing                                                  | nothing            |
| `npm run test:integration`                                  | Each service's HTTP API + real SQL migrations on PGlite; platform DB tests; the 4-process system test | nothing            |
| `TEST_DATABASE_URL=postgres://… npm run test:integration`   | Same, against a real PostgreSQL server (one throwaway database per suite)                             | Postgres 14+       |
| `npm test`                                                  | unit + integration                                                                                    | nothing            |
| `npm run test:e2e`                                          | Playwright browser journeys against the full stack                                                    | Playwright browser |
| `npm run test:perf`                                         | k6 load test of the public read path                                                                  | running stack, k6  |
| `k6 run tests/performance/join-race.js`                     | k6 concurrency test: many users join one group at once                                                | running stack, k6  |
| `npm run typecheck && npm run lint && npm run format:check` | Static gates                                                                                          | nothing            |

## Levels

### 1. Unit (`packages/*/test/*.test.ts`, `services/*/test/unit`, `apps/web/test/unit`)

Business rules live in `@ft/domain` and are tested without I/O: fare and fee arithmetic in paise (including the
brief's ₹18,000 → ₹12,199 example), the six-stage status machine, date-tolerant matching, join/leave
eligibility and role permissions. Identity and notifications service layers are tested with in-memory repositories
and a controllable clock (lockout windows, token expiry). Groups' service tests need real SQL (row locks, seat
counters, quote expiry), so they run on PGlite in the integration tier; its unit tier keeps config, dates and timers. Platform tests cover config fail-fast, the error envelope (no stack-trace
leaks), HMAC signatures (tamper, replay window) and JWT verification (wrong key, expiry, `none`, wrong audience,
wrong `typ`, invalid role).

### 2. Integration (`services/*/test/integration`, `packages/*/test/integration`)

Each service is built with `buildApp(deps)` against a fresh database with the **real committed migrations**, then
exercised through HTTP with `app.inject` (gateway tests also use Supertest on a real socket). These suites cover
every endpoint, validation errors, BOLA/IDOR (user B cannot read or change user A's data → 404/403), admin-only
routes, idempotency-key replay and reuse, outbox rows for each event, signed event consumption and dedupe.

### 3. System (`tests/integration/full-stack.test.ts`)

Starts identity, groups, notifications and gateway as **separate OS processes**, each with its own embedded
database, and drives the brief's scenarios through the gateway only:

1. register → search Bengaluru → Delhi → join → updated seat count and dashboard;
2. create group → second user's create is redirected (`MATCHING_GROUP_EXISTS`) → search finds it → join;
3. minimum reached → admin requests quotes → adds an itemised quote → members get `QUOTE_ADDED`
   notifications via signed events → one confirms with names as on ID, one rejects;
4. admin moves the group to `BOOKING_CONFIRMED` → overview analytics count it; booked members cannot leave;
   plus security checks (401/403/404 for `/internal`) and DPDP erasure propagating from identity to groups.

### 4. End-to-end (`tests/e2e`, Playwright)

Browser journeys for travellers and admins against the full stack started by `playwright.config.ts`.
Locally the Firefox project runs (Chromium is used in CI).

### 5. Performance and concurrency (`tests/performance`, k6)

Start the backend with production-like limits raised for a single load-generator IP, seed it, then run k6:

```bash
RATE_LIMIT_MAX=10000000 AUTH_RATE_LIMIT_MAX=100000 npm run dev -- --api   # terminal 1
npm run seed && k6 run -e SLEEP=0 tests/performance/search-load.js       # terminal 2
k6 run -e USERS=60 tests/performance/join-race.js
```

Results measured on 2026-12-12 on the development machine (single host, Node 20, PGlite, all traffic via the gateway):

| Scenario                                       | Result                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------- |
| Search + featured, 50 VUs with 1 s think time  | 0 errors, p95 11.7 ms                                                 |
| Search + featured, 50 VUs, no think time       | 1,379 req/s, 0 errors in 110,290 requests, p95 33 ms                  |
| 60 users join one 40-seat group simultaneously | exactly 40 seats taken, 39 joins + creator, 21 clean 409/422 refusals |
| Same test with the default gateway limits      | 429 `RATE_LIMITED` after 300 req/min from one IP — the limiter works  |

Re-run later on 2026-12-12 after the security and performance merges (seat caps, active quote on list pages, other
desktop programs using about 3 CPU cores at the same time, so not directly comparable with the first table):

| Scenario                                                         | Result                                            |
| ---------------------------------------------------------------- | ------------------------------------------------- |
| Search + featured, no think time, with read-path quote UPDATE    | 380 req/s, p95 132 ms, 0 errors                   |
| Same, after making quote reads write-free (commit `1babf04`)     | 916 req/s, 0 errors in 73,296 requests, p95 52 ms |
| 60 users join one 40-seat group                                  | 40/40 seats, never oversold, 61/61 checks         |
| Web JS per public page (production build, gzip, HTML-referenced) | 185–197 KB (was 218–232 KB before removing Radix) |

Final run on 2026-12-12 after phone verification (F6) and Ed25519 event signatures (F9) were merged. Another
job was using about 14 of the 20 CPU cores (load average 16–25), so throughput is not comparable with the tables
above; the search read path did not change between the runs (`git diff 1babf04` touches only create/join and the
auth route list).

| Scenario                                                   | Result                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------ |
| Search + featured, no think time                           | 287 req/s, 0 errors in 23,014 requests, p95 217 ms (< 300)   |
| 60 users (phones verified in setup) join one 40-seat group | 40/40 seats, never oversold, 61/61 checks, 21 clean refusals |

`join-race.js` verifies each user's phone in `setup()`: it requests a code through the gateway, reads it from
identity's development-only SMS outbox (`IDENTITY_URL`, default `http://localhost:4001`, loopback only, absent in
production) and refreshes the session to get a token with `pv: true`.

These numbers describe one laptop-class machine, not production capacity.

## What the tests do **not** prove yet

- **Row-lock races on real Postgres.** PGlite runs one connection at a time, so local concurrency tests show the
  logic never oversells but cannot exercise Postgres locking. CI runs the integration suite again against a real
  Postgres 16 container (`integration-postgres` job) to cover this. Locally, `npm run verify:postgres` does the same
  in one command (throwaway `postgres:16-alpine` container on 127.0.0.1, random password, removed at exit); it needs
  Docker access and has not been run on the development machine yet.
- **Docker images** have not been built on the development machine (no Docker daemon access); CI builds them.
- **Real airline, payment, email or SMS integrations** do not exist; their adapters are simulated or log-only.

## Writing a new test

1. Decide the level: pure rule → `@ft/domain` unit test; service behaviour → service unit test with fakes
   (or an integration test when it depends on SQL: locks, constraints, counters);
   HTTP/DB behaviour → integration test with `createTestDb(schema, { migrationsFolder })`.
2. Run it and check it fails _for the reason you expect_ (not a typo or import error).
3. Implement, rerun, then run `npm test` before committing.
4. For anything security-relevant, also write the negative test (wrong user, wrong role, tampered input).
