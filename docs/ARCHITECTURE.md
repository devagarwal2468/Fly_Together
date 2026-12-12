# FlyTogether India — Architecture

Status: living document. Last updated 2026-12-12.

## 1. Goals and constraints

- Product: travellers on the same Indian route and date pool into a **travel group**; when the group is big
  enough, an operator requests **airline group quotes**, enters them in the admin console, and members confirm.
  The MVP uses a **simulated booking commitment** — no money moves, no airline integration exists yet.
- Honesty constraints are part of the architecture: fares are _estimates_ or _admin-entered quotes_, demo data is
  flagged `is_demo`, nothing claims an airline partnership.
- Built to be deployable: database per service, stateless services, env-based config, health checks, migrations.

## 2. Service map

```
 Browser ──HTTPS──► web (Next.js BFF, :3000)
                        │  server-side fetch, access token from httpOnly cookie
                        ▼
                   gateway (:4000)  rate limits · CORS · request ids · routing · admin overview composition
             ┌──────────┼───────────────┬───────────────────┐
             ▼          ▼               ▼                   │
      identity (:4001) groups (:4002)  notifications (:4003)│
        users, auth     groups, members,  per-user inbox     │
        JWT + JWKS      matching, quotes, channel adapters   │
                        bookings, admin                      │
                        analytics                            │
             │  outbox ──HMAC-signed HTTP events──►  /internal/events
             └──────────────────────────────────────────────►
```

| Service           | Owns (database)                                                                                                                                     | Business capability                                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **identity**      | `users`, `refresh_tokens`, `consents`, `login_throttle`, `phone_verifications`, `phone_send_counters`, `outbox_events`                              | Registration, login, token issuing (EdDSA), JWKS, profile, phone verification (OTP), admin user list                               |
| **groups**        | `travel_groups`, `group_members`, `airline_quotes`, `booking_requests`, `group_status_history`, `idempotency_keys`, `erased_users`, `outbox_events` | Group creation, smart matching, join/leave, status workflow, quotes, quote responses, booking requests, admin analytics read model |
| **notifications** | `notifications`, `processed_events`                                                                                                                 | Turns domain events into per-user inbox items; email/SMS channel adapters (log-only today)                                         |
| **gateway**       | none                                                                                                                                                | Single public entry point, rate limiting, CORS, request-id propagation, blocks `/internal/*`, composes `/api/admin/overview`       |
| **web**           | none                                                                                                                                                | UI and BFF: session cookies, server-side calls to the gateway                                                                      |

### Why these boundaries (and not nine services)

The brief suggested nine services. We split only where a boundary is a real business capability with its own data:

- **Matching, quotes and booking requests live inside `groups`.** They all mutate one aggregate (a group's seats,
  status and members). Splitting them would turn a single database transaction (e.g. "add quote + move status +
  reset decisions") into a distributed saga with no benefit at our scale. Matching is a pure function in
  `@ft/domain`, so it can be lifted into its own service later without rewriting rules.
- **Payment is a port, not a service.** `PaymentProvider` is an interface in `groups` with a
  `SimulatedCommitmentProvider`. A real gateway (escrow / payment aggregator) plugs in behind it.
- **Admin & analytics** is split by data ownership: each service exposes admin endpoints over its own data; the
  gateway composes the dashboard overview. A separate analytics service would only duplicate data today.

See `docs/adr/` for the decision records.

## 3. Communication

- **Synchronous:** web → gateway → service, JSON over HTTP. Contracts are zod schemas in `@ft/contracts`.
- **Asynchronous events:** transactional outbox. A producer writes the business change and the event row in the
  same transaction (`enqueueEvent(tx, ...)`). `OutboxRelay` polls and POSTs each event to every subscriber URL with an
  HMAC-SHA256 signature (`x-ft-signature: t=<ms>,v1=<hex>`, 5-minute replay window). Delivery is at-least-once;
  consumers dedupe on event id (`processed_events`) inside the handling transaction. Failed deliveries back off
  exponentially (cap 10 min) and become dead letters after 15 attempts.
- **Why no broker yet:** the dev machine has no Docker/Redis access and the event volume is tiny. The outbox is
  the part that matters for correctness; the transport can be swapped for Redis Streams/NATS behind the relay.

### Events (see `packages/contracts/src/events.ts`)

| Event                                       | Producer | Consumers                                                       |
| ------------------------------------------- | -------- | --------------------------------------------------------------- |
| `user.registered`                           | identity | notifications (welcome)                                         |
| `user.erased`                               | identity | any service holding personal data about the user (DPDP erasure) |
| `group.created`                             | groups   | notifications                                                   |
| `group.member_joined` / `group.member_left` | groups   | notifications                                                   |
| `group.status_changed`                      | groups   | notifications (all active members)                              |
| `group.quote_added`                         | groups   | notifications (all active members)                              |
| `group.quote_responded`                     | groups   | notifications                                                   |

Every payload carries `recipientUserIds`, so consumers never call back into the producer.

## 4. Security model

- **Tokens:** identity signs short-lived (15 min) EdDSA (Ed25519) access tokens with `iss`/`aud`/`exp`; the
  algorithm is pinned on verification. Other services verify via identity's JWKS (`/.well-known/jwks.json`), so
  only identity can mint tokens. Refresh tokens are opaque random strings stored **hashed**, rotated on every use,
  with reuse detection that revokes the whole token family.
- **Passwords:** argon2id (m=19456 KiB, t=2, p=1 — OWASP Password Storage Cheat Sheet baseline), min 15 / max 128 chars (NIST SP 800-63B-4, no composition rules), common-password blocklist,
  dummy hash on unknown email to equalise timing. Sign-in throttling counts failures per HMAC(email, client IP)
  (5 / 15 min) and per HMAC(email) (50 / 15 min) in `login_throttle`, reserving each attempt atomically before
  argon2 runs; unknown emails are throttled identically and every refusal is `429 TOO_MANY_ATTEMPTS`, so neither the
  status nor the timing reveals whether an account exists.
- **Phone verification (F6, seat squatting):** creating or joining a group needs a verified Indian mobile number.
  Identity sends a 6-digit code (CSPRNG) through an `SmsSender` port, stores only an HMAC of it (key from
  `PHONE_OTP_SECRET`), compares in constant time, allows 5 wrong codes per code, 10 min validity, 60 s between sends and
  daily caps of 5 per account, 5 per number and 30 per client IP (SMS pumping / toll fraud). A verified number is unique
  among active accounts. Access tokens carry `pv`; groups refuses create/join with `403 PHONE_VERIFICATION_REQUIRED`
  without it (`REQUIRE_PHONE_VERIFICATION`, default true, refused as false in production). The only SMS adapter is
  log-only: production sends nothing and answers 503 until a DLT-registered provider adapter exists (TRAI rules);
  development prints the code locally and serves it on a loopback-only identity route for the seed and tests.
- **Authorization:** every service verifies the token itself (no trust in forwarded headers). Role checks use
  `can(role, action)` from `@ft/domain`. Object-level checks (BOLA) are enforced in the service layer: a user can
  only read/modify their own memberships, bookings and notifications.
- **Service-to-service:** `/internal/*` routes require the HMAC signature and are blocked at the gateway. Consumers
  also check the event's `source` against an allow-list per event type (`DEFAULT_EVENT_SOURCES` in `@ft/contracts`:
  `user.*` from identity, `group.*` from groups; `registerEventConsumer` applies it unless given its own
  `allowedSources`) and answer `403 FORBIDDEN` without processing otherwise. This is defence in depth only: every
  service holds the same `EVENT_SIGNING_SECRET`, so a compromised service can still sign an event and claim another
  source. **Follow-up:** per-producer keys (consumers hold a source → key map, or Ed25519 signatures so consumers
  hold only public keys), with the destination bound into the signed string.
- **Browser:** tokens live in `HttpOnly; Secure; SameSite=Lax` cookies set by the Next.js BFF; mutations go through
  server actions/route handlers with origin checks. Security headers via helmet / Next config.
- **Privacy (DPDP Act 2023 minded):** co-travellers see only a seat count, plus first name + initial for members
  who opted in (`shareNameWithGroup`, default off). Contact numbers are visible to admins only. Logs redact tokens,
  passwords and phone numbers. Errors are logged through `serializeError` (`@ft/platform`), which keeps only name,
  message, code, constraint and stack, and strips SQL text and bound `params:` values (drizzle puts them in the
  message), so a failed insert cannot write an email, phone or password hash to the logs.
- **No payment data stored.** Simulated commitments only.

## 5. Data and money conventions

- Money: integer **paise** everywhere (API, DB `bigint`/`integer`, domain). Formatting happens only in the UI.
- Dates: travel dates are `date` (`YYYY-MM-DD`, airport-local calendar day); timestamps are `timestamptz` UTC.
- IDs: UUID v4 (`gen_random_uuid()` or `crypto.randomUUID()`).
- Every table has `created_at`; mutable tables have `updated_at` and, where concurrent edits matter, `version`.

## 6. Service internals (same layout everywhere)

```
services/<name>/
  src/
    main.ts            composition root: config → logger → db → migrate → buildApp → relay → listen
    app.ts             buildApp(deps): FastifyInstance — pure dependency injection, used by tests
    config.ts          zod env schema (extends baseConfigSchema)
    db/schema.ts       drizzle tables (re-exports outbox/processed tables from @ft/platform)
    repositories/      data access, interfaces + drizzle implementations
    services/          business logic; depends on repository interfaces, clock, event publisher
    routes/            controllers: parse with @ft/contracts, call services, map to DTOs
  drizzle/             generated SQL migrations (committed)
  test/unit/           service-layer tests
  test/integration/    buildApp + PGlite + real migrations, exercised with app.inject
  Dockerfile
```

## 7. Ports and configuration

| Service       | Port | Key env                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| web           | 3000 | `GATEWAY_URL`, `SESSION_COOKIE_SECURE`                                                                                                                                                                                                                                                                                                               |
| gateway       | 4000 | `IDENTITY_URL`, `GROUPS_URL`, `NOTIFICATIONS_URL`, `JWKS_URL`, `CORS_ORIGINS`, `RATE_LIMIT_*`                                                                                                                                                                                                                                                        |
| identity      | 4001 | `DATABASE_URL`, `JWT_PRIVATE_KEY`, `EVENT_SUBSCRIBERS`, `EVENT_SIGNING_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PHONE_OTP_SECRET`, `PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY`                                                                                                                                                                            |
| groups        | 4002 | `DATABASE_URL`, `JWKS_URL`, `EVENT_SUBSCRIBERS`, `EVENT_SIGNING_SECRET`, `PLATFORM_FEE_PER_SEAT_PAISE`, `DEFAULT_MIN_GROUP_SIZE`, `DEFAULT_TARGET_SIZE`, `BOOKING_DEADLINE_DAYS_BEFORE`, `MATCH_TOLERANCE_DAYS`, `MAX_ACTIVE_GROUPS_PER_USER`, `MAX_SEATS_PER_MEMBER`, `MAX_MEMBER_SHARE_BPS`, `REJOIN_COOLDOWN_HOURS`, `REQUIRE_PHONE_VERIFICATION` |
| notifications | 4003 | `DATABASE_URL`, `JWKS_URL`, `EVENT_SIGNING_SECRET`                                                                                                                                                                                                                                                                                                   |

Without `DATABASE_URL` (development only) each service opens an embedded PGlite database under `PGLITE_DIR/<service>`.
Production refuses to start without `DATABASE_URL`.

## 8. Scaling path

1. Today: one instance per service, Postgres per service (can share one server with separate databases).
2. Horizontal: services are stateless; run N replicas behind a load balancer. The outbox relay claims batches with a lease
   (`SELECT ... FOR UPDATE SKIP LOCKED` + `next_attempt_at = now + lease`), so several replicas can relay safely and a
   crashed relay's batch is retried when its lease ends; gateway rate limiting needs a shared store (Redis) at that point.
3. Search hot path: cache `/groups/search` per (route, date) for a few seconds; add a read replica.
4. Events: swap HTTP push for Redis Streams/NATS JetStream behind `OutboxRelay` when consumers multiply.
