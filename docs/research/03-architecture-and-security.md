# 03 — Architecture & Security Review (FlyTogether India MVP)

Date: 2026-12-12 · Status: recommendation, for an ADR decision · Scope: the planned stack in the brief (npm workspaces, Fastify services, Drizzle + PGlite/pg, HTTP outbox relay, Next.js 16 BFF).

Conventions: `[Sn]` = source in §7. **UNVERIFIED** = I could not confirm it from a primary source. Numbers marked _(design choice)_ are my engineering defaults, not values taken from a standard.

---

## 1. Design critique

### 1.1 What is right

- **Pure `domain` package + zod `contracts`.** The group state machine and seat rules can be tested without I/O, and one schema serves validation, types and event versioning. Keep it.
- **Transactional outbox + idempotent consumers.** This is the standard way to update a DB and publish an event atomically without 2PC. The relay _may publish more than once_, so consumers must dedupe by message id [S1].
- **BFF with an httpOnly cookie.** Tokens never reach browser JS. This matches Next.js's "External HTTP APIs / zero-trust" model [S2].
- **Database-per-service as a boundary rule.** It stops cross-module joins, which is the coupling that hurt Shopify's monolith [S3].

### 1.2 Real problems (fix them; they do not change the stack)

1. **Node 20 is end-of-life.** The Node release schedule lists v20 `end: 2026-04-30`. v22 ends 2027-04-30 and v24 ends 2028-04-30 [S4]. Production must run **Node 24 LTS**. Until the dev machine is upgraded, CI should test on 20 and 24, and code must avoid APIs that exist only on 24 (for example `crypto.argon2`, see §3.2). Next 16.5.1 declares `node >=20.9.0` (npm, checked today), so the framework is not the blocker.
2. **PGlite cannot test concurrency.** Its README says: _"PGlite is single user/connection."_ [S5]. Tests for `FOR UPDATE`, lock waits, deadlocks, `SKIP LOCKED` and serialization failures will pass on PGlite without proving anything. Keep PGlite for fast unit and repository tests. Add a CI job against a real Postgres **service container** on GitHub Actions; this does not need local Docker [S6]. Run the concurrency suite, the migrations and k6 smoke tests there.
3. **Abuse of the core flow is not modelled.** OWASP API6:2023 uses an airline example in which an attacker books 90% of a flight's seats and then cancels to force prices down [S7]. For FlyTogether, the same attack is joining groups to inflate demand before the admin negotiates a quote. See §2.3 and §3.

### 1.3 Over-engineered for an MVP

Four services, a gateway and an HTTP event relay mean four deploys, four DBs, four sets of secrets and a distributed-debugging burden, for a team that probably has one or two developers. The industry record supports starting with a monolith:

- Fowler: _"you shouldn't start a new project with microservices"_ and should _"build a new application as a monolith initially"_ (2015) [S8].
- Shopify chose a **modular monolith**: components with public APIs and exclusive data ownership, enforced by tooling. They wrote that _"no architecture is often the best architecture in the early days"_ (2019) [S3].
- Airbnb ran a Rails monolith, "Monorail", until it had grown from about 200 to about 1,000 engineers. By then engineers were _"on average 15 hours each week"_ delayed by reverts and rollbacks, and only then did it move to SOA [S9].
- Booking.com was still migrating its historical monolith to SOA in 2022, according to a university talk listing (secondary source) [S10]. I found **no primary engineering source** on MakeMyTrip's or Expedia's monolith-to-services history (**UNVERIFIED**; leave them out of the pitch).

**Recommendation: services-ready modular monolith, deployable as one process.** Keep the planned package layout. Each service is a workspace exposing (a) a Fastify plugin and (b) a thin standalone `main.ts`. The MVP runs one `app-host` process that registers the identity, groups and notifications plugins behind the gateway routes. Notes:

- **DB-per-service becomes schema-per-service in one Postgres cluster.** Each service gets its own schema and DB role, with no grants on other schemas, and its own Drizzle migrations folder. The boundary holds; ops cost drops.
- **Outbox stays as designed.** The relay is in-process in the MVP. The transport interface (`deliver(event, subscriber)`) is HTTP now and Redis Streams/NATS later.
- Split a service out only when a measured reason appears: independent scaling, team ownership, or a different SLO. This keeps the pitch line "event-driven, service-bounded architecture" true without paying the microservice tax now.
- **Gateway:** keep it as the single public API edge (rate limits, JWT verification, CORS). Services must not be publicly reachable.

### 1.4 Gaps to add to the MVP

Money stored as integer **paise** (`bigint`). All timestamps as `timestamptz` in UTC, displayed in IST. An append-only **audit log** for admin actions. **Consent records** (§4). A per-route **authorization matrix** (§3.1). Hold-expiry sweeper jobs.

---

## 2. Concrete patterns

### 2.1 Transactional outbox and relay

```sql
CREATE TABLE groups.outbox (
  event_id      uuid PRIMARY KEY,            -- also the consumer dedupe key
  aggregate_type text NOT NULL, aggregate_id uuid NOT NULL,
  aggregate_seq bigint NOT NULL,             -- = group.version after the change
  type text NOT NULL, schema_version int NOT NULL,
  payload jsonb NOT NULL, correlation_id text, causation_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (aggregate_id, aggregate_seq));
CREATE TABLE groups.outbox_delivery (        -- one row per (event, subscriber)
  event_id uuid REFERENCES groups.outbox, subscriber text,
  status text NOT NULL DEFAULT 'pending',    -- pending|delivered|dead
  attempts int NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text, PRIMARY KEY (event_id, subscriber));
```

- **Write path.** Insert the business row, the outbox row and its delivery rows in **one transaction**. `publish()` helpers in `platform` accept only a transaction handle, so it is impossible to publish outside a transaction. This guards against the documented drawback that developers forget to publish [S1].
- **Relay loop.** `SELECT … FROM outbox_delivery WHERE status='pending' AND next_attempt_at<=now() ORDER BY event_id LIMIT 100 FOR UPDATE SKIP LOCKED`. Postgres documents `SKIP LOCKED` as suitable "with multiple consumers accessing a queue-like table" [S11]. POST to the subscriber, then mark the row delivered in the same transaction.
- **Retry.** Exponential backoff with full jitter [S12]: `delay = random(0, min(15 min, 1 s × 2^attempts))` _(design choice)_. After 20 attempts _(design choice)_, set `status='dead'`, raise an alert and expose an admin re-drive. Each subscriber has its own row, so one failing subscriber never blocks another.
- **Ordering.** `SKIP LOCKED` with several relays reorders events. For the MVP, run **one active relay**, elected with `pg_try_advisory_lock(<const>)`. Consumers apply only when `aggregate_seq > last_seen_seq` for that aggregate. This makes them tolerant of reordering and duplicates, so the relay can later be scaled out.
- **Dedupe.** The consumer keeps an `inbox(event_id PK, consumer)` table. `INSERT … ON CONFLICT DO NOTHING` runs in the **same transaction** as the side effect, and 0 rows inserted means the event was already handled, so return 200.
- **HTTP auth.** Each request is signed with `X-Signature: HMAC-SHA256(secret, timestamp + "." + body)` plus `X-Timestamp`. Reject requests outside ±5 min _(design choice)_. Subscriber URLs come from static config, never from the DB (SSRF, §3).
- **Retention.** Delete delivered outbox rows older than 7 days _(design choice)_. Only the analytics read model needs history.

### 2.2 Idempotency keys (join / confirm / booking-request)

Modelled on Stripe's API v1 behaviour. Keys are client-generated, **V4 UUID** recommended, up to 255 characters, and must not contain PII. Stripe removes keys after at least 24 h. It **errors if the parameters differ** from the original request. It saves the result only once execution begins, so validation failures and requests that conflict with a concurrent request can be retried [S13]. Brandur's Postgres design adds `UNIQUE(user_id, idempotency_key)`, `locked_at`, a stored `response_code`/`response_body`, 409 for an in-flight duplicate, and a reaper running at about 72 h [S14].

Simplification for FlyTogether: every mutation is **local to one DB** (booking is simulated, with no foreign call). So skip Brandur's multi-phase recovery points:

```
BEGIN;
 INSERT INTO idempotency_keys(user_id,key,request_hash,locked_at) VALUES(...)
   ON CONFLICT (user_id,key) DO NOTHING RETURNING id;
 -- 0 rows → SELECT the existing row:
 --   hash differs → 422 IDEMPOTENCY_KEY_REUSED; response NULL → 409 IN_PROGRESS;
 --   else replay stored code+body
 <domain mutation + outbox insert>
 UPDATE idempotency_keys SET response_code=..., response_body=..., locked_at=NULL;
COMMIT;
```

Other rules:

- `request_hash = sha256(method|route|canonical-JSON body)`.
- Require the `Idempotency-Key` header on all three POSTs.
- The BFF generates the key once per user intent (stored in the form state), not once per HTTP attempt.
- Add **natural idempotency** as a backstop: `UNIQUE (group_id, user_id) WHERE status IN ('joined','confirmed')`.

### 2.3 Preventing overbooking

`groups(id, target_seats int, seats_taken int, status, version bigint, CHECK (seats_taken BETWEEN 0 AND target_seats))`.

- **Counters: use a conditional UPDATE, not read-then-write.**
  ```sql
  UPDATE groups SET seats_taken = seats_taken + $n, version = version + 1
  WHERE id=$g AND status='OPEN' AND seats_taken + $n <= target_seats
  RETURNING version;          -- 0 rows → 409 GROUP_FULL / GROUP_CLOSED
  ```
  Under READ COMMITTED, a concurrent second updater _"will wait for the first updating transaction to commit"_. The WHERE clause _"is re-evaluated to see if the updated version of the row still matches"_ [S15]. So two last-seat joins cannot both succeed, and the `CHECK` constraint is the final safety net.
- **Multi-step workflow transitions** (confirm, quote accept, status changes) need several reads and domain logic. Use `SELECT … FROM groups WHERE id=$g FOR UPDATE`, run the pure `domain` function on that locked snapshot, then write. Always lock in the order **group → membership**, which avoids deadlocks.
- **SERIALIZABLE** is an alternative. It requires a generic retry on SQLSTATE `40001` around the **whole** transaction [S15]. Use it only if invariants span many rows.
- **Holds.** A join creates `membership(status='held', hold_expires_at=now()+X)`. A sweeper releases expired holds with the same conditional decrement.
- **Abuse limits** _(design choices)_: a verified email or phone before joining, at most 3 active holds per user, and velocity alerts. These address API6 [S7].

### 2.4 Optimistic concurrency (admin edits of quotes and groups)

Return `ETag: "<version>"`. On write, require `If-Match`, then run `UPDATE … WHERE id=$id AND version=$v` and bump `version`. If 0 rows change, return `412 Precondition Failed` with the current state. This prevents two admins from silently overwriting each other's quote.

### 2.5 Pagination

Use **keyset (cursor)** pagination for user-facing lists: `WHERE (depart_date, id) > ($d, $id) ORDER BY depart_date, id LIMIT $n+1`, with an opaque base64 cursor and `limit ≤ 50`. Postgres notes that rows skipped by `OFFSET` "still have to be computed inside the server" [S16]. Offset pagination is acceptable for small admin tables.

### 2.6 Caching search

- **MVP: no Redis.** Rely on the composite index `(origin, destination, depart_date) WHERE status='OPEN'`. Add an in-process LRU (TTL 30 s _(design choice)_) in groups for `(route, date)` searches, invalidated by the group's own events. Label seat counts in search as indicative. The authoritative check is the conditional UPDATE.
- **Conflict to know about:** a nonce-based CSP forces dynamic rendering and disables static generation and ISR. PPR is "incompatible" with it [S17]. So page-level caching is off if nonces are used. Cache at the data layer instead.
- **Later:** a shared Redis cache with the same keys, plus `Cache-Control: public, max-age=30` on the anonymous search API only.

### 2.7 Read models for admin analytics

Start with Postgres **materialized views** in the groups schema: `route_demand_daily` and a funnel of `joined→confirmed→booked`. Run `REFRESH MATERIALIZED VIEW CONCURRENTLY` every 5 min _(design choice)_, which requires a unique index on the view. When analytics moves to its own service, feed it from the same outbox events and keep the read model rebuildable (truncate and replay).

---

## 3. Security checklist

### 3.1 Mapping to OWASP Top 10:2025 [S18] and API Top 10:2023 [S19]

- **A01 Broken Access Control / API1 BOLA** (the biggest risk here):
  - Every groups and passenger repository function takes an `actor` and filters by it. There is no `getGroupById(id)` without an actor.
  - The passenger list is visible only to members of that group.
  - Use UUID ids. OWASP prefers unpredictable ids but treats them as a complement to authorization checks, not a replacement, and asks for authorization tests [S20].
  - Test matrix: user A must get 404 for every resource of user B.
- **API3 BOPLA / mass assignment:**
  - Input zod schemas use `.strict()` and never accept `role`, `status`, `seats_taken` or `userId`.
  - Response DTOs are explicit allow-lists. Next.js warns against passing raw DB rows to client components and recommends minimal DTOs from a server-only Data Access Layer [S2].
- **API5 Broken Function Level Authorization (admin):**
  - All admin routes live under `/admin/*`, guarded by a deny-by-default Fastify hook that checks `role==='admin'` **in the service**, not only in the gateway or UI.
  - Every admin mutation writes to the audit log.
  - Next.js docs: a page-level check does not protect Server Actions, which must re-verify authentication and authorization themselves [S2].
  - Never authorize only in `proxy.ts`/middleware. CVE-2025-29927 let attackers bypass Next.js middleware with the `x-middleware-subrequest` header (CVSS 9.1) [S21].
- **A03 Software Supply Chain:**
  - Commit the lockfile and install with `npm ci`.
  - Dependabot (security and version updates), CodeQL default setup, and `npm audit --omit=dev --audit-level=high` as a CI gate.
  - Pin third-party Actions by commit SHA.
  - Patch Next.js promptly. The React Server Components RCE (CVE-2025-55182, Dec 2025) required Next ≥16.0.7 on the 16.x line [S22]. Current npm `latest` is 16.5.1 (checked today).
- **A05 Injection:** Drizzle query builders and parameterized `sql` only. Lint-ban `sql.raw` with request data.
- **API4 Resource consumption:** `bodyLimit` of 100 KB _(design choice)_, page size capped at 50, timeouts on proxied calls.
- **API7 / SSRF in the gateway:**
  - Upstreams come from a static map `{ '/api/groups': GROUPS_URL, … }`, never from host, path or query input.
  - Do not follow redirects.
  - Strip client-supplied `x-user-*`, `x-internal-*`, `x-forwarded-*` and `x-middleware-subrequest` headers.
  - RFC 8725 §3.10 also warns that `jku`/`x5u` header URLs are an SSRF vector, so ignore them and use a local JWKS [S23].
- **A09 Logging & Alerting:** see §5. Alert on login-failure spikes, 403 spikes on admin routes and outbox dead letters.
- **A10 Mishandling of Exceptional Conditions:** one error mapper in `platform`. Fail closed: an authorization error is always a deny. Never leak stack traces or SQL text.

**ASVS level:** OWASP ASVS 5.0.0 was released on 30 May 2025 [S24]. Target **L1 for the MVP** and **L2 before real customers**, since the app holds PII and identity documents. Per-level requirement counts are **UNVERIFIED**.

### 3.2 Passwords

- **argon2id, m=19456 KiB (19 MiB), t=2, p=1.** This is an OWASP minimum configuration. Alternatives are m=47104/t=1/p=1 and m=12288/t=3/p=1 [S25].
- **Library: `@node-rs/argon2`** (2.2.2 on npm, prebuilt native). Its defaults are exactly m=19456, t=2, p=1, argon2id [S26], but pass the parameters explicitly anyway.
- `node:crypto.argon2` was added only in **v24.7.0** and is experimental (stability 1) [S27], so it is unusable on Node 20.
- **Fallback: `node:crypto.scrypt`, N=2^17, r=8, p=1** [S25]. Tested today on Node 20.20.2: these parameters throw `ERR_CRYPTO_INVALID_SCRYPT_PARAMS` with the default `maxmem`, so set `maxmem: 256*1024*1024`.
- Avoid bcrypt (72-byte input limit [S25]).
- Optional pepper: an HMAC key kept outside the DB [S25].
- **Policy (NIST SP 800-63B-4, final, July 2025)** [S28][S29]:
  - Minimum **15 characters** when the password is the only factor, or 8 when used inside MFA.
  - Accept at least 64 characters.
  - **No composition rules** and no periodic forced change.
  - Check against a blocklist of common and compromised passwords.
  - At most 100 consecutive failures before the authenticator is disabled.
- **Product decision for the owner:** a 15-character minimum, or email/phone OTP as a second factor, which allows 8.

### 3.3 Tokens, sessions and cookies

- **Access token:** a JWT signed by identity with **EdDSA (Ed25519)** using `jose`. The gateway and services verify it against a local JWKS.
- **Verification follows RFC 8725** [S23]:
  - Pin `algorithms: ['EdDSA']` (§3.1).
  - Check `iss = "https://auth.flytogether.in"` and `aud = "flytogether-api"` (§3.8–3.9).
  - Use explicit typing, `typ: "at+jwt"` (§3.11).
  - Look up `kid` only in the local key set (§3.10).
- **Lifetimes:** `exp` of 10 min _(design choice)_. Claims are `sub`, `role` and `sid` only, with no PII because a JWT is readable.
- **Key rotation:** publish the new `kid`, sign with it, and retire the old key once the maximum token lifetime has passed.
- **Refresh token:** an opaque 256-bit random value, stored only as SHA-256 in identity, **rotated on every use**. RFC 9700 says that on reuse of a rotated token the server _"will revoke the active refresh token"_, so revoke the whole token family [S30].
- **Cookies** [S31]:
  - `__Host-ft_at`: `HttpOnly; Secure; SameSite=Lax; Path=/`, no `Domain`.
  - `__Secure-ft_rt`: `HttpOnly; Secure; SameSite=Strict; Path=/api/auth/refresh`. `__Host-` would force `Path=/`.
  - Logout revokes the `sid` server-side.
- **CSRF:**
  - Next.js Server Actions accept only POST and compare `Origin` with `Host`/`X-Forwarded-Host` [S2].
  - For `route.ts` handlers, add your own check: reject unsafe methods when `Sec-Fetch-Site: cross-site`, with an `Origin` fallback. Treat a missing or `null` Origin as unproven.
  - OWASP says SameSite is defence-in-depth, not a full CSRF defence [S32].
  - Configure `serverActions.allowedOrigins` only if a proxy changes the host.
- **Security headers:**
  - Use the Next.js nonce CSP from `proxy.ts`: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`. `'unsafe-eval'` is needed in dev only [S17].
  - Add HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy` [S33].
  - Use `@fastify/helmet` on the gateway, with `default-src 'none'` for JSON APIs.

### 3.4 Brute force, credential stuffing and enumeration

- **Gateway** `@fastify/rate-limit`: global 300/min per IP; login and OTP 5/min per IP _and_ per normalised account _(design choices)_.
- **Account-level failure counter** with exponential lockout. OWASP ties the counter to the account, not the IP, and warns about lockout being used for DoS [S34].
- The in-memory rate-limit store is correct only for a **single instance**. Move to a Redis store before scaling out.
- **Enumeration:**
  - Use the same message and status code for login, registration and reset ("If that email exists, we sent a link") [S34].
  - On unknown users, still verify against a dummy argon2 hash so timing matches [S34].
- Add MFA and breached-password checks before real customers. OWASP calls MFA the best defence against credential stuffing [S34].

### 3.5 Secrets, logs, service-to-service

- **Config:** loaded and validated with zod in `platform/config`, fail-fast. Nothing secret behind `NEXT_PUBLIC_`.
- **Production secrets** live in the cloud secret manager. Enable GitHub secret scanning with push protection.
- **Logs:** pino `redact.paths` (with `remove: true`) for `req.headers.authorization`, `req.headers.cookie`, `*.password`, `*.phone`, `*.email` and `*.passport*` [S35]. Log `user_id`, never names, emails or phones.
- **Service-to-service, MVP:**
  - Services sit on a private network.
  - Each service **re-verifies the user JWT** (zero trust), not a gateway-set `x-user-id`.
  - Relay → subscriber calls use the HMAC signatures from §2.1.
- **Service-to-service, later:** mTLS through the platform or a service mesh when services are split across hosts. A shared static internal token gives the weakest guarantees: no per-caller identity and hard to rotate.

---

## 4. India compliance engineering

### 4.1 DPDP Act 2023 and DPDP Rules 2025

**Status:** notified as G.S.R. 846(E), Gazette dated **13 Nov 2025**. PIB gives 14 Nov [S36][S37].

**Commencement** [S36]:

| Rules                | In force from                            |
| -------------------- | ---------------------------------------- |
| 1, 2, 17–21          | Publication                              |
| 4 (Consent Managers) | +1 year (≈13 Nov 2026, already in force) |
| 3, 5–16, 22, 23      | +18 months (≈**13 May 2027**)            |

In January 2026 MeitY _proposed_ shortening some of these timelines, for example Significant Data Fiduciary obligations to 12 months. I found **no notified amendment** (**UNVERIFIED**; re-check the Gazette before launch) [S38]. The commencement date of the Act's own substantive sections should also be confirmed (**UNVERIFIED**).

Build to the Rules now. Engineering consequences:

- **Notice and consent (Rule 3):** a separate, plain consent notice per purpose [S37]. Append-only `consent_records(id, user_id, purpose_code, notice_version, notice_sha256, granted_at, withdrawn_at, channel)`. Purposes: `account`, `group_matching_and_cotraveller_display`, `booking_processing`, `marketing` (opt-in, off by default). Withdrawal must be one click and must stop downstream processing, so emit a `ConsentWithdrawn` event.
- **Security safeguards (Rule 6)** [S36]: encryption, masking or tokenisation; access control; access logs with monitoring; backups; **retain logs and personal data for one year** for breach detection; processor contracts. In practice: encryption at rest (managed Postgres), field-level encryption for ID-document numbers, admin access logging.
- **Breach (Rule 7)** [S36]:
  - Notify each affected user "without delay" through their account or registered contact.
  - Notify the Board "without delay", then send a detailed report **within 72 hours**.
  - Keep a runbook and pre-written templates.
- **Retention (Rule 8(3))** [S36]: keep personal data, traffic data and processing logs for **at least one year** from processing, even after account deletion (the Gazette's e-commerce illustration), then erase. The Third Schedule's 3-year inactivity erasure applies to e-commerce entities with at least 2 crore users, so not to us yet. Implement `retention_until` per record class and a deletion job that tombstones the account at once and purges after the 1-year hold.
- **Rights:** access, correction and erasure requests answered **within 90 days**; a published contact or DPO [S37].
- **Children:** verifiable parent or guardian consent is required [S37]. Group travel will include minors as _passengers_. The MVP should allow accounts for adults only and collect child passenger data only from the booking adult, with a guardian declaration. **Needs legal review.**
- **Penalties** go up to ₹250 crore for security-safeguard failures, and ₹200 crore each for breach-notification and children's-data failures [S37].
- **Co-traveller display (data minimisation):** show **first name + last initial** (e.g. "Priya S."), plus optional city, only to members of the same group and only under the `group_matching_and_cotraveller_display` consent. Never show phone, email, age or PNR to other members. Admin sees full data, and every view is logged. Allow "show as 'Traveller 3'" as an opt-out.

### 4.2 CERT-In Directions, 28 Apr 2022 (sec 70B(6), IT Act; verbatim from the primary PDF) [S39]

- Report the incidents listed in Annexure I, which include _data breach_, _data leak_ and _unauthorised access of IT systems/data_, **"within 6 hours of noticing"** them.
- _"enable logs of all their ICT systems and maintain them securely for a rolling period of 180 days … within the Indian jurisdiction."_
- Synchronise clocks with the **NTP servers of NIC or NPL**, or servers traceable to them.
- Designate a **Point of Contact** for CERT-In.

The May 2022 FAQ softened localisation according to some law firms; the exact reading is **UNVERIFIED** [S40].

**Engineering:**

- Host in an Indian region.
- Ship logs to India-region storage. Retain security logs **≥1 year**, which satisfies both the 180-day rule and DPDP Rule 6.
- Configure chrony with NIC/NPL servers or a provider time source traceable to them.
- The incident runbook runs **two clocks**: CERT-In at 6 h and the DPDP Board at "without delay" plus 72 h.

### 4.3 RBI card data

RBI circular RBI/2022-2023/95 (28 Jul 2022): from **1 Oct 2022**, _"no entity in the card transaction / payment chain, other than the card issuers and / or card networks, shall store CoF data"_. Tokenisation (CoFT) is the route for saved cards [S41]. That circular now sits under RBI's "withdrawn" heading, and payment aggregator rules were consolidated into Master Directions dated 15 Sep 2025 [S42]. Whether the current CoF wording is unchanged is **UNVERIFIED**, but the design consequence is the same either way:

- Never let card data touch our servers. Use an RBI-authorised payment aggregator's hosted checkout or tokenisation, and store only its order and payment reference ids.
- Model `payment_intent` now (status: `simulated` | `pending` | `captured` | `failed`) so the simulated step can be swapped for a real payment aggregator without a schema change.

---

## 5. Observability and operations

- **Logs:**
  - pino JSON with `service`, `env`, `version`, `request_id`, `user_id`, `route`, `status` and `latency_ms`.
  - The gateway accepts an incoming `x-request-id` only if it is a UUID; otherwise it generates one. The id is propagated downstream and copied into the outbox `correlation_id`; `causation_id` is the triggering event's id.
  - Adopt W3C `traceparent` and OpenTelemetry when services split.
- **Health checks:**
  - `/livez` reports only that the process is up.
  - `/readyz` checks the DB with `SELECT 1`, that migrations are at the expected head, and that outbox lag is below the threshold.
  - Both are internal only, not proxied by the gateway.
- **Metrics** (`prom-client`, internal `/metrics`):
  - RED (rate, errors, duration) per route.
  - **Outbox lag** (age of the oldest pending delivery) and dead-letter count.
  - Idempotency 409 and 422 counts; `GROUP_FULL` rate; login failures by outcome; DB pool saturation.
- **Backups:** managed Postgres in an Indian region with continuous WAL archiving and **PITR** [S43]. Targets: RPO ≤5 min, RTO ≤1 h _(design choices)_. Run a **quarterly restore drill** into a scratch instance, with row-count checks.
- **Migrations:**
  - Generate SQL with drizzle-kit and commit it. Review it, then apply it as a **separate deploy step**, never on app boot when there are several instances.
  - Use **expand/contract** (parallel change [S44]): add the nullable column, dual-write, backfill in batches, switch reads, then drop in a later release.
  - Use `CREATE INDEX CONCURRENTLY`, which cannot run inside a transaction, and set `SET lock_timeout='5s'` on DDL.
  - Run the migration suite against real Postgres in CI, not PGlite.

---

## 6. Prioritised actions

**Must do in MVP (pitch-ready)**

1. Modular monolith: one host process, schema plus role per service, and the outbox with an in-process relay (single active relay via advisory lock, jittered backoff, inbox dedupe).
2. Conditional-UPDATE seat counter with a `CHECK` constraint; `FOR UPDATE` for workflow transitions; hold expiry; a per-user hold cap.
3. Required `Idempotency-Key` on join, confirm and booking-request; unique membership index.
4. BOLA and BFLA: actor-scoped repositories, deny-by-default `/admin`, cross-user 404 tests, audit log.
5. argon2id (19456/2/1) via `@node-rs/argon2`; generic auth errors with equal timing; rate limits on login and OTP.
6. EdDSA JWT (10 min, pinned alg, iss/aud/typ checks) plus rotating refresh token; `__Host-`/`__Secure-` cookies; Origin/Sec-Fetch-Site checks on `route.ts`; nonce CSP.
7. CI: Node 20 and 24 matrix, a real-Postgres service-container job for concurrency and migrations, `npm audit`, CodeQL, Dependabot.
8. Consent-records table, minimised co-traveller display, pino redaction, request ids, `/livez` and `/readyz`.

**Before real customers**

1. Deploy on **Node 24 LTS**, in an Indian cloud region, on managed Postgres with PITR and a tested restore.
2. Complete the DPDP Rule 3/6/7/8 implementation: notices, withdrawal, 90-day rights workflow, 1-year retention jobs, breach runbook with the 6 h and 72 h clocks, CERT-In PoC, NTP, India-resident logs kept ≥1 year.
3. MFA or OTP for users; mandatory MFA for admins; breached-password blocklist.
4. ASVS L2 self-assessment plus an external penetration test; legal review of children's data and payment-aggregator integration (no card data stored).
5. Secret manager, JWT key-rotation runbook, alerting on outbox lag, dead letters and authentication anomalies.

**At scale**

1. Split groups and notifications into separate deployments when metrics justify it; Redis Streams or NATS relay adapter; Redis-backed rate limits and cache.
2. CDC-based relay (log tailing [S1]) if polling load matters; a dedicated analytics service fed by events.
3. mTLS or service mesh, OpenTelemetry tracing, read replicas for search, partitioning outbox and audit tables by month.

---

## 7. Sources

- S1 microservices.io, Transactional outbox — https://microservices.io/patterns/data/transactional-outbox.html
- S2 Next.js, Data Security guide (updated 2026-11-11) — https://nextjs.org/docs/app/guides/data-security
- S3 Shopify Engineering, "Deconstructing the Monolith" (2019-02-21) — https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity
- S4 Node.js Release schedule — https://raw.githubusercontent.com/nodejs/Release/main/schedule.json
- S5 PGlite README (npm `@electric-sql/pglite` 0.6.3) — https://github.com/electric-sql/pglite
- S6 GitHub Docs, Creating PostgreSQL service containers — https://docs.github.com/actions/guides/creating-postgresql-service-containers
- S7 OWASP API6:2023 — https://api-security.owasp.org/editions/2023/en/0xa6-unrestricted-access-to-sensitive-business-flows
- S8 M. Fowler, MonolithFirst (2015) — https://martinfowler.com/bliki/MonolithFirst.html
- S9 InfoQ, Airbnb monolith → SOA (2019) — https://www.infoq.com/news/2019/02/airbnb-monolith-migration-soa/
- S10 TU Delft lunch lecture listing, Booking.com (2022; secondary) — https://ch.tudelft.nl/activities/event/2022/lunch-lecture-16/
- S11 PostgreSQL, SELECT locking clause — https://www.postgresql.org/docs/current/sql-select.html
- S12 AWS Architecture Blog, Exponential Backoff and Jitter — https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/
- S13 Stripe API, Idempotent requests — https://docs.stripe.com/api/idempotent_requests
- S14 Brandur Leach, Implementing Stripe-like idempotency keys in Postgres — https://brandur.org/idempotency-keys
- S15 PostgreSQL, Transaction Isolation — https://www.postgresql.org/docs/current/transaction-iso.html
- S16 PostgreSQL, LIMIT and OFFSET — https://www.postgresql.org/docs/current/queries-limit.html
- S17 Next.js, Content Security Policy guide (updated 2026-11-16) — https://nextjs.org/docs/app/guides/content-security-policy
- S18 OWASP Top 10:2025 — https://top10.owasp.org/2025/0x00_2025-Introduction
- S19 OWASP API Security Top 10 2023 — https://api-security.owasp.org/editions/2023/en/0x11-t10
- S20 OWASP API1:2023 BOLA — https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization
- S21 NVD CVE-2025-29927 — https://nvd.nist.gov/vuln/detail/CVE-2025-29927
- S22 Next.js advisory (React RSC RCE, CVE-2025-55182 / CVE-2025-66478) — https://nextjs.org/blog/CVE-2025-66478 ; React blog — https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components
- S23 RFC 8725, JWT Best Current Practices — https://www.rfc-editor.org/rfc/rfc8725.html
- S24 OWASP ASVS project — https://owasp.org/www-project-application-security-verification-standard/
- S25 OWASP Password Storage Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- S26 `@node-rs/argon2` README (npm 2.2.2) — https://github.com/napi-rs/node-rs/tree/main/packages/argon2
- S27 Node.js v24 crypto docs (`crypto.argon2`, added v24.7.0) — https://nodejs.org/download/release/v24.8.0/docs/api/crypto.html
- S28 NIST SP 800-63B-4 — https://pages.nist.gov/800-63-4/sp800-63b.html
- S29 NIST CSRC, SP 800-63B-4 Final (Jul 2025) — https://csrc.nist.gov/pubs/sp/800/63/b/4/final
- S30 RFC 9700, OAuth 2.0 Security BCP (Jan 2025) §2.2.2, §4.14 — https://www.rfc-editor.org/rfc/rfc9700.html
- S31 MDN, Set-Cookie (cookie prefixes) — https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Set-Cookie
- S32 OWASP CSRF Prevention Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- S33 OWASP HTTP Headers Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
- S34 OWASP Authentication Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- S35 pino docs, redaction (local `node_modules/pino/docs/redaction.md`, v10.4.0) — https://github.com/pinojs/pino/blob/main/docs/redaction.md
- S36 DPDP Rules 2025, Gazette G.S.R. 846(E) text (third-party-hosted copy of the Gazette) — https://dpdpa.com/DPDP_Rules_2025_English_only.pdf
- S37 PIB Backgrounder, "DPDP Rules, 2025 Notified" — https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf
- S38 S.S. Rana / Mondaq, MeitY proposal to cut timelines (Jan 2026; secondary) — https://ssrana.in/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs/
- S39 CERT-In Directions under 70B(6), 28.04.2022 — https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf
- S40 Linklaters on CERT-In FAQs (secondary) — https://www.linklaters.com/en/insights/blogs/digilinks/2022/may/india-new-and-onerous-cyber-security-framework-and-breach-reporting-obligations
- S41 RBI circular RBI/2022-2023/95 — https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12363&Mode=0
- S42 RBI Master Directions, Regulation of Payment Aggregators (2025) — https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896
- S43 PostgreSQL, Continuous Archiving and PITR — https://www.postgresql.org/docs/current/continuous-archiving.html
- S44 M. Fowler / D. Sato, ParallelChange — https://martinfowler.com/bliki/ParallelChange.html

Package versions checked on npm today: next 16.5.1, @node-rs/argon2 2.2.2, jose 6.3.1, fastify 5.12.9, @fastify/rate-limit 11.3.0, @fastify/http-proxy 11.7.2, @fastify/helmet 13.2.1, pino 10.4.0, drizzle-orm 0.45.4, @electric-sql/pglite 0.6.3.
