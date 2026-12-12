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
             │  outbox ─Ed25519-signed HTTP events─►  /internal/events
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
  Ed25519 signature made with **the producer's own private key** (`x-ft-signature: t=<ms>,v2=<base64url>` over
  `"FlyTogether event signature v2\n" + t + "\n" + body`, 5-minute replay window). Delivery is at-least-once; consumers dedupe on event id (`processed_events`) inside the handling
  transaction. Failed deliveries back off exponentially (2 s, 4 s, … cap 10 min) and become dead letters after 15
  attempts (at most ~69 min of automatic retries).
- **Retention (F15):** published outbox rows are deleted after `OUTBOX_RETENTION_DAYS` (7), dead letters after
  `DEAD_LETTER_RETENTION_DAYS` (30; each purge logs a warning listing what it deletes), `processed_events` after
  `PROCESSED_EVENTS_RETENTION_DAYS` (35). Dedupe must outlive every way an event can arrive again: automatic retries
  (~69 min) and a manual re-send while the event is still in the producer's outbox (≤ 30 days for a dead letter,
  ≤ 7 days for a published event), so 35 = 30 + ~1 h + ~5 days margin (pinned by
  `packages/platform/test/integration/retention.test.ts`). All purges run hourly.
- **Why no broker yet:** the dev machine has no Docker/Redis access and the event volume is tiny. The outbox is
  the part that matters for correctness; the transport can be swapped for Redis Streams/NATS behind the relay.

### Events (see `packages/contracts/src/events.ts`)

| Event                                        | Producer | Consumers                                                       |
| -------------------------------------------- | -------- | --------------------------------------------------------------- |
| `user.registered`                            | identity | notifications (welcome)                                         |
| `user.erased`                                | identity | any service holding personal data about the user (DPDP erasure) |
| `user.consent_withdrawn` / `consent_granted` | identity | groups (airline data sharing; applied by `version`)             |
| `group.created`                              | groups   | notifications                                                   |
| `group.member_joined` / `group.member_left`  | groups   | notifications                                                   |
| `group.status_changed`                       | groups   | notifications (all active members)                              |
| `group.quote_added`                          | groups   | notifications (all active members)                              |
| `group.quote_responded`                      | groups   | notifications                                                   |

Every notifying payload carries `recipientUserIds`, so consumers never call back into the producer. The consent
events notify nobody and carry `{ userId, purpose, version }` instead.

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
- **Service-to-service:** `/internal/*` routes require a valid event signature and are blocked at the gateway.
  Consumers also check the event's `source` against an allow-list per event type (`DEFAULT_EVENT_SOURCES` in
  `@ft/contracts`: `user.*` from identity, `group.*` from groups; `registerEventConsumer` applies it unless given its
  own `allowedSources`) and answer `403 FORBIDDEN` without processing otherwise.
- **Per-producer Ed25519 event keys (F9):** each producer signs with its own private key (`EVENT_SIGNING_KEY`); each
  consumer holds only public keys, `EVENT_VERIFY_KEYS=identity:<public key>,groups:<public key>`, for exactly the
  producers it reads from (groups: identity; notifications: identity and groups; the gateway: none). An event is
  accepted only if the public key of its declared `source` verifies the signature (`401` otherwise). Because a
  consumer holds no key that can sign, a compromised notifications (or groups) cannot forge identity events such
  as `user.erased`; a compromised producer can still forge only its own event types. The signed message starts with
  a fixed context string so a signature made by the same key for another purpose never verifies as an event. Two
  keys per source are accepted during a rotation; production refuses missing, malformed, placeholder or shared
  keys. Events are sent unchanged to every subscriber, so the destination is not part of the signed message: a
  consumer could only pass on, within 5 minutes, an event the other consumers receive anyway (dedupe by id makes
  that a no-op). If a producer ever sends different events to different consumers, bind the destination into the
  signature.
- **Hash keys stay in identity:** the consent IP hash and the login-throttle keys derive (HKDF, one label each) from
  `IDENTITY_HASH_SECRET`, which only identity has; they no longer derive from the event key.
- **Consent withdrawal (F8d):** withdrawing `group-booking-data-sharing` in identity emits `user.consent_withdrawn`
  (and giving it again `user.consent_granted`), each with a per-(user, purpose) `version`. Groups keeps the newest
  state in `user_consents`, refuses quote confirmations with `422 CONSENT_REQUIRED`, cancels unbooked
  confirmations and drops their passenger names (BOOKED requests are already with the airline and are kept, as with
  erasure). The `account` consent cannot be withdrawn on its own: deleting the account is the way to end it.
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

| Service       | Port | Key env                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| web           | 3000 | `GATEWAY_URL`, `SESSION_COOKIE_SECURE`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| gateway       | 4000 | `IDENTITY_URL`, `GROUPS_URL`, `NOTIFICATIONS_URL`, `JWKS_URL`, `CORS_ORIGINS`, `RATE_LIMIT_*`                                                                                                                                                                                                                                                                                                                                                             |
| identity      | 4001 | `DATABASE_URL`, `JWT_PRIVATE_KEY`, `EVENT_SUBSCRIBERS`, `EVENT_SIGNING_KEY` (identity's private key), `IDENTITY_HASH_SECRET`, `DEAD_LETTER_RETENTION_DAYS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PHONE_OTP_SECRET`, `PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY`                                                                                                                                                                                                     |
| groups        | 4002 | `DATABASE_URL`, `JWKS_URL`, `EVENT_SUBSCRIBERS`, `EVENT_SIGNING_KEY` (groups' private key), `EVENT_VERIFY_KEYS` (`identity:<public key>`), `PROCESSED_EVENTS_RETENTION_DAYS`, `DEAD_LETTER_RETENTION_DAYS`, `PLATFORM_FEE_PER_SEAT_PAISE`, `DEFAULT_MIN_GROUP_SIZE`, `DEFAULT_TARGET_SIZE`, `BOOKING_DEADLINE_DAYS_BEFORE`, `MATCH_TOLERANCE_DAYS`, `MAX_ACTIVE_GROUPS_PER_USER`, `MAX_SEATS_PER_MEMBER`, `MAX_MEMBER_SHARE_BPS`, `REJOIN_COOLDOWN_HOURS` |
| notifications | 4003 | `DATABASE_URL`, `JWKS_URL`, `EVENT_VERIFY_KEYS` (`identity:<public key>,groups:<public key>`), `PROCESSED_EVENTS_RETENTION_DAYS`                                                                                                                                                                                                                                                                                                                          |

Without `DATABASE_URL` (development only) each service opens an embedded PGlite database under `PGLITE_DIR/<service>`.
Production refuses to start without `DATABASE_URL`.

## 8. Scaling path

1. Today: one instance per service, Postgres per service (can share one server with separate databases).
2. Horizontal: services are stateless; run N replicas behind a load balancer. The outbox relay claims batches with a lease
   (`SELECT ... FOR UPDATE SKIP LOCKED` + `next_attempt_at = now + lease`), so several replicas can relay safely and a
   crashed relay's batch is retried when its lease ends; gateway rate limiting needs a shared store (Redis) at that point.
3. Search hot path: cache `/groups/search` per (route, date) for a few seconds; add a read replica.
4. Events: swap HTTP push for Redis Streams/NATS JetStream behind `OutboxRelay` when consumers multiply.
