# FlyTogether India: API reference

This reference describes the public HTTP API that clients reach through the **gateway** under `/api`. It was written from
the code on branch `develop`. Sources:

| Topic                         | Source of truth                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| Public surface, path rewrites | `services/gateway/src/routes/route-table.ts`, `routes/proxy.ts`, `routes/overview.ts` |
| Handlers, status codes        | `services/{identity,groups,notifications}/src/routes/*.ts`                            |
| Request/response shapes       | `packages/contracts/src/*.ts` (zod)                                                   |
| Error envelope                | `packages/platform/src/http.ts`, `errors.ts`                                          |
| Auth                          | `packages/platform/src/auth.ts`, `tokens.ts`, `packages/domain/src/permissions.ts`    |

Where the code is ambiguous or inconsistent, this document says so in a **Note**.

---

## 1. Conventions

### 1.1 Base URL and routing

- Local stack: `http://localhost:4000` (gateway, `docker-compose.yml`). Every public path starts with `/api`.
- The gateway forwards a request only if its path matches the fixed route table below. Anything else, including every
  `/internal/*` path, gets `404 NOT_FOUND` from the gateway.
- Paths with encoded dots, slashes, backslashes or NUL (`%2e`, `%2f`, `%5c`, `%00`, including double encoding), a literal
  `\`, or `.`/`..` segments are rejected with `400 VALIDATION_FAILED` before routing.
- Allowed methods: `GET POST PUT PATCH DELETE`. `OPTIONS` is answered by CORS and never proxied.
- Request body limit at the gateway is **64 KiB**. Each service also uses 64 KiB.

| Match     | Public path                  | Upstream       | Upstream path                |
| --------- | ---------------------------- | -------------- | ---------------------------- |
| children  | `/api/auth/*`                | identity       | `/auth/*`                    |
| exact     | `/api/me`                    | identity       | `/me`                        |
| tree      | `/api/me/consents[/…]`       | identity       | `/me/consents[/…]`           |
| tree      | `/api/admin/users[/…]`       | identity       | `/admin/users[/…]`           |
| exact     | `/api/admin/identity-stats`  | identity       | `/admin/stats`               |
| exact     | `/api/.well-known/jwks.json` | identity       | `/.well-known/jwks.json`     |
| tree      | `/api/groups[/…]`            | groups         | `/groups[/…]`                |
| tree      | `/api/me/groups[/…]`         | groups         | `/me/groups[/…]`             |
| tree      | `/api/me/bookings[/…]`       | groups         | `/me/bookings[/…]`           |
| children  | `/api/bookings/*`            | groups         | `/bookings/*`                |
| tree      | `/api/admin/groups[/…]`      | groups         | `/admin/groups[/…]`          |
| tree      | `/api/admin/bookings[/…]`    | groups         | `/admin/bookings[/…]`        |
| exact     | `/api/admin/group-stats`     | groups         | `/admin/stats`               |
| tree      | `/api/notifications[/…]`     | notifications  | `/notifications[/…]`         |
| (gateway) | `/api/admin/overview`        | gateway itself | composes both `/admin/stats` |

"exact" = only that path; "tree" = the path and anything below it; "children" = only paths below it. The query string is
passed through unchanged.

### 1.2 Headers

| Direction | Header                                                      | Behaviour                                                                                                                                                                                                                                                                                                                                                                           |
| --------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request   | `Authorization: Bearer <access token>`                      | Forwarded. Verified by each service (the gateway itself verifies only for `/api/admin/overview`).                                                                                                                                                                                                                                                                                   |
| Request   | `Idempotency-Key`                                           | Forwarded. Honoured on three groups endpoints only (see §1.6).                                                                                                                                                                                                                                                                                                                      |
| Request   | `X-Request-Id`                                              | Accepted if it matches `^[A-Za-z0-9._-]{1,64}$`, otherwise replaced with a UUID. Echoed on every response and sent upstream.                                                                                                                                                                                                                                                        |
| Request   | others                                                      | Allowlist only: `accept`, `accept-language`, `authorization`, `content-length`, `content-type`, `idempotency-key`, `if-none-match`, `user-agent`. Cookies, `x-forwarded-*`, `forwarded`, `x-real-ip`, `x-user-*`, `x-internal-*`, `x-ft-signature` are dropped. `X-Forwarded-For` is rebuilt by the gateway; `X-Forwarded-Proto/Host` are added only when `TRUST_PROXY` is enabled. |
| Response  | `x-request-id`                                              | Always present.                                                                                                                                                                                                                                                                                                                                                                     |
| Response  | `idempotent-replayed: true`                                 | Present when a stored idempotent response was replayed.                                                                                                                                                                                                                                                                                                                             |
| Response  | `cache-control: no-store`                                   | Identity sets this on `/auth/*`, `/me*`, `/admin/*`. JWKS uses `public, max-age=300`.                                                                                                                                                                                                                                                                                               |
| Response  | `x-ratelimit-limit`, `x-ratelimit-remaining`, `retry-after` | From the rate limiter.                                                                                                                                                                                                                                                                                                                                                              |

CORS (gateway): origins from `CORS_ORIGINS` (a `*` wildcard is refused when `NODE_ENV=production`); allowed request
headers `authorization, content-type, idempotency-key, x-request-id`; exposed headers
`x-request-id, retry-after, x-ratelimit-limit, x-ratelimit-remaining`; `credentials: false`; preflight `max-age` 600 s.

> **Note:** `idempotent-replayed` and `x-ratelimit-reset` are **not** in the CORS `exposedHeaders`, so browser clients
> on another origin cannot read them.

### 1.3 Authentication and roles

- **Access token:** JWT, `alg: EdDSA` (Ed25519), header `typ: at+jwt`, `iss: flytogether-identity`,
  `aud: flytogether-api`, claims `sub` (user id), `role` (`USER` | `ADMIN`), `name`, `pv` (boolean: the account has
  a verified mobile number, §3.13; a token without `pv` counts as not verified). Lifetime
  `ACCESS_TOKEN_TTL_SECONDS` (default **900 s**, allowed 60–3600). Clock tolerance 5 s.
- Groups and notifications verify tokens against the identity JWKS (`/.well-known/jwks.json`, cached up to 10 min, refetched
  on unknown `kid`). Identity verifies with its own public key.
- **Refresh token:** opaque, 32 random bytes base64url (43 chars). Lifetime `REFRESH_TOKEN_TTL_DAYS` (default **30**).
  Rotated on every refresh. Presenting an already-rotated or revoked token revokes the **whole token family** (reuse
  detection) and returns 401.
- **Login throttling:** failed sign-ins are counted per email _and client IP_ (5 per 15 min, then that client is
  refused for 15 min) and per email across all clients (50 per 15 min, against distributed guessing). A refused attempt
  gets `429 RATE_LIMITED`, reason `TOO_MANY_ATTEMPTS`, even with the correct password. Unknown emails are throttled
  exactly like registered ones and get the same status, body and argon2 cost, so the answer never reveals whether an
  account exists. The client IP is identity's `req.ip`, i.e. the gateway's `x-forwarded-for` only when identity runs
  with `TRUST_PROXY=true`; otherwise every client behind the gateway shares one per-email bucket.

Auth levels used below:

| Level     | Meaning                                                                                                                                                                          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| public    | No token needed. On groups public routes a valid token is used if present (optional auth); an invalid token is ignored, not rejected.                                            |
| signed-in | Valid access token required, else `401 UNAUTHENTICATED`. Some routes also check a permission that every role has (`group:create`, `group:join`, `group:leave`, `quote:respond`). |
| ADMIN     | Valid token and `role = ADMIN`, else `403 FORBIDDEN`. The permission checked is given per route.                                                                                 |

Permissions (`packages/domain/src/permissions.ts`): `USER` has `group:create, group:join, group:leave, quote:respond`.
`ADMIN` has all of those plus `group:update-status, group:update, quote:create, passengers:view, bookings:manage,
analytics:view, users:view`.

### 1.4 Error envelope

Every error has this shape (`ErrorResponse` in `packages/contracts/src/errors.ts`):

```json
{
  "error": {
    "code": "BUSINESS_RULE",
    "message": "This group does not have enough free seats",
    "reason": "GROUP_FULL",
    "requestId": "b1f0…"
  }
}
```

`reason` is present only for errors that carry one (all 409 and 422, `TOO_MANY_ATTEMPTS`, and the phone verification
reasons in §3.13). `details` is present only when
set (for example `[{ path, message }]` on validation errors, `{ groupIds }` on `MATCHING_GROUP_EXISTS`). `requestId` is
set by the services and gateway.

| HTTP            | `code`                 | Produced by                                                                                                                                                                              |
| --------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400             | `VALIDATION_FAILED`    | zod failure (`details: [{ path, message }]`), `ValidationError`, unsafe path, invalid cursor, invalid `Idempotency-Key`, and Fastify client errors (bad JSON, unsupported content type). |
| 413 / other 4xx | `VALIDATION_FAILED`    | Fastify's own client errors keep their status code (for example body too large → 413) but use code `VALIDATION_FAILED`.                                                                  |
| 401             | `UNAUTHENTICATED`      | Missing/invalid/expired token; wrong credentials; invalid event signature.                                                                                                               |
| 403             | `FORBIDDEN`            | Role lacks the permission; non-member responding to a quote; `reason: PHONE_VERIFICATION_REQUIRED` on create/join without a verified phone (§4.6, §4.7).                                 |
| 404             | `NOT_FOUND`            | Unknown route (gateway or service) or missing resource.                                                                                                                                  |
| 409             | `CONFLICT`             | `ConflictError` / explicit `AppError(409)`; always has `reason`.                                                                                                                         |
| 422             | `BUSINESS_RULE`        | `BusinessRuleError`; always has `reason`.                                                                                                                                                |
| 429             | `RATE_LIMITED`         | Gateway rate limiter (no `reason`); sign-in throttling (`reason: TOO_MANY_ATTEMPTS`); phone codes (`RESEND_COOLDOWN`, `TOO_MANY_CODES`, §3.13).                                          |
| 503             | `UPSTREAM_UNAVAILABLE` | Gateway could not reach a service (connection error or `UPSTREAM_TIMEOUT_MS`, default 10 s), or the overview could not read both stats; `reason: SMS_UNAVAILABLE` (§3.13).               |
| 500             | `INTERNAL`             | Unhandled error; message is generic, stack never sent.                                                                                                                                   |

### 1.5 Rate limits (gateway)

| Bucket                                                                      | Limit (default)                                     | Config                | Key                                                             |
| --------------------------------------------------------------------------- | --------------------------------------------------- | --------------------- | --------------------------------------------------------------- |
| Every route except health                                                   | **300 requests / minute**                           | `RATE_LIMIT_MAX`      | user id if the access token verifies, else client IP (`req.ip`) |
| `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/refresh` | **10 requests / minute**, separate bucket per route | `AUTH_RATE_LIMIT_MAX` | client IP                                                       |
| `POST /api/me/phone/verification`, `.../resend`, `.../confirm`              | **10 requests / minute**, separate bucket per route | `AUTH_RATE_LIMIT_MAX` | user id (these need a valid token)                              |

- **Why per user:** mobile carriers often put many subscribers behind one public IPv4 address (carrier-grade NAT), and a
  college network does the same. Keying signed-in traffic by the token's `sub` stops one busy neighbour from locking
  everyone else on that address out. A token that fails verification counts against the IP, so made-up tokens cannot
  buy fresh buckets (`rateLimitKey` in `services/gateway/src/app.ts`; integration tests in `proxy.test.ts`).
- Over the limit: `429 RATE_LIMITED`, message `Too many requests, slow down`, with `retry-after`.
- The store is **in memory**: correct for one gateway replica only (comment in `app.ts`).
- `req.ip` is the socket address unless `TRUST_PROXY` is set. Behind a load balancer without `TRUST_PROXY`, all clients
  share one bucket.
- `POST /api/auth/logout` is not in the auth list, so it uses the general 300/min bucket.

### 1.6 Idempotency-Key

Implemented in `services/groups/src/services/idempotency.ts` and `repositories/idempotency-store.ts`. Honoured **only** on:

- `POST /api/groups` (create)
- `POST /api/groups/{id}/join`
- `POST /api/groups/{id}/quote-response`
- `POST /api/groups/{id}/leave` (no body; the hash covers the route only)
- `POST /api/bookings/{id}/cancel` (no body)
- `POST /api/admin/groups/{id}/quotes` (a retried quote is replayed, not created a second time)

Rules:

| Case                                                                                                        | Result                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header absent                                                                                               | The request runs normally (no protection).                                                                                                                |
| Header present but not 1–255 printable ASCII characters without spaces (`^[\x21-\x7e]{1,255}$`, after trim) | `400 VALIDATION_FAILED`, details path `headers.idempotency-key`.                                                                                          |
| First use of `(user, key)`                                                                                  | Key reserved, handler runs. On a 2xx result the status and JSON body are stored. On any error the reservation is deleted, so the same key can be retried. |
| Same user + same key + same request                                                                         | Stored status and body are replayed, the handler does **not** run again, response header `idempotent-replayed: true`.                                     |
| Same user + same key + different request                                                                    | `422 BUSINESS_RULE`, reason `IDEMPOTENCY_KEY_REUSED`.                                                                                                     |
| Same key while the first request is still running                                                           | `409 CONFLICT`, reason `IDEMPOTENCY_IN_PROGRESS`. Retry shortly.                                                                                          |
| A reservation with no stored result older than 5 min                                                        | Treated as abandoned (crashed request). An identical request takes it over and runs again.                                                                |

- Keys are scoped **per user** (`user_id` from the token), so two users can use the same key.
- "Same request" = SHA-256 over `"<METHOD> <upstream path>\n" + canonical JSON of the validated input` (object keys
  sorted, `undefined` dropped). The hash is taken after zod parsing, so defaults are applied, unknown keys are dropped and
  strings are normalised (e.g. whitespace in passenger names): `{"seats":2}` and `{"seats":2,"shareNameWithGroup":false}`
  are the same request.
- Stored keys are purged 48 hours after they were created (an hourly job in the groups process). A retry with the same
  key after that runs as a new request.

> **Note:** the key reservation, the business transaction and the "complete" write are three separate database steps. If
> the process dies after the business commit and before "complete", an identical retry after 5 minutes runs the handler
> again. Business rules then usually refuse it (`ALREADY_MEMBER`, `MATCHING_GROUP_EXISTS`), so the client gets an error
> instead of the original success.

### 1.7 Pagination

Keyset pagination with an **opaque** cursor. Send the previous response's `nextCursor` as `?cursor=`; `nextCursor: null`
means last page. Order is always newest first (`created_at DESC, id DESC`). A malformed cursor returns `400`.

| Endpoint                   | `limit`           | Cursor                                       |
| -------------------------- | ----------------- | -------------------------------------------- |
| `GET /api/admin/users`     | 1–100, default 20 | yes, max 200 chars                           |
| `GET /api/admin/groups`    | 1–100, default 20 | yes, max 200 chars                           |
| `GET /api/notifications`   | 1–50, default 20  | yes, max 200 chars                           |
| `GET /api/admin/bookings`  | 1–200, default 50 | **none** (first N only)                      |
| `GET /api/groups/featured` | 1–24, default 6   | none                                         |
| `GET /api/groups/search`   | none              | none (at most 200 candidate groups are read) |
| `GET /api/me/bookings`     | none              | none (fixed cap of 200, newest first)        |
| `GET /api/me/groups`       | none              | none                                         |

> **Note:** the cursor encodings differ by service (identity: base64url JSON `{t,i}`; groups: base64url JSON `{c,i}`;
> notifications: base64url `"<ISO>|<id>"`). Clients must treat them as opaque.

### 1.8 Money, dates and identifiers

- **Money is integer paise** everywhere (requests, responses, events, database). ₹4,500 = `450000`. The `Paise` schema
  accepts integers 0 to 100,000,000 (₹10 lakh) per seat. Fields named `*Total` are per-seat amount × seats.
- **Fees:** `platformFeeTotal = PLATFORM_FEE_PER_SEAT_PAISE × seats` (default 19,900 paise = ₹199 per seat);
  `feeTax = round(platformFeeTotal × FEE_TAX_BPS / 10000)` (default 0 bps); `totalPayable = groupFareTotal +
platformFeeTotal + feeTax`; `estimatedSaving = individualFareTotal − totalPayable` (negative means the group deal costs
  more); `isSaving = estimatedSaving > 0`.
- **Basis points:** `depositPercentBps` 0–10000 (2500 = 25 %).
- **Calendar dates** (`travelDate`, `returnDate`, `individualFareObservedAt`, `weekStart`): `YYYY-MM-DD`, must be a real
  calendar day. "Today" is computed in **IST (UTC+05:30)**.
- **Instants** in responses: ISO 8601 in UTC with milliseconds, e.g. `2027-01-14T18:29:00.000Z`. Instants in requests
  (`IsoDateTime`): ISO 8601 with `Z` or an offset, e.g. `2027-01-01T18:00:00+05:30`.
- **Booking deadline** (set on group creation): 23:59 IST on (travel date − `BOOKING_DEADLINE_DAYS_BEFORE`, default 21)
  days, but never earlier than now + 24 h. If even now + 24 h is after 23:59 IST on the day before travel, creation fails
  with `TRAVEL_TOO_SOON`.
- **City codes** (`CityCode`): accepts an IATA code, city name or alias, case-insensitive (e.g. `BLR`, `Bengaluru`,
  `bangalore`); the API stores and returns the 3-letter IATA code. Only the cities in `packages/domain/src/cities.ts`
  are known; others fail with `Unknown city: …`.
- **Phone** (`IndianMobile`): spaces and hyphens removed, optional `+91`/`91`/`0` prefix, then 10 digits starting 6–9;
  stored as `+91XXXXXXXXXX`.
- **Names** (`PersonName`, `GovernmentIdName`): 2–80 characters, letters (any script), marks, space, `.`, `'`, `-`.
  `GovernmentIdName` also collapses repeated spaces.
- **Seats** (`Seats`): integer 1–9 (`MAX_SEATS_PER_BOOKING`). It uses `z.coerce`, so `"3"` is also accepted.
- Ids are UUIDs. Path `{id}` parameters that are not UUIDs return `400`.

---

## 2. Health (not under `/api`)

| Method | Path            | Response                                                                                                      |
| ------ | --------------- | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/health/live`  | `200 {"status":"ok","service":"gateway"}`                                                                     |
| GET    | `/health/ready` | `200 {"status":"ready",…}` when every service answers its `/health/live`, else `503 {"status":"not-ready",…}` |

Health routes are excluded from rate limiting. Each service has the same two routes on its own port (ready = database ping).

---

## 3. Identity endpoints

### 3.1 `POST /api/auth/register`: public, 10/min

Body `RegisterInput`:

| Field         | Type    | Constraints                                                                                                                                                                   |
| ------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | string  | `PersonName`                                                                                                                                                                  |
| `email`       | string  | trimmed, lowercased, valid email, max 254                                                                                                                                     |
| `password`    | string  | 15–128 chars; not in the built-in common-password list; must not contain the email local part (if ≥ 3 chars); must not contain `flytogether` (ignoring spaces, `.`, `_`, `-`) |
| `phone`       | string? | `IndianMobile`                                                                                                                                                                |
| `acceptTerms` | `true`  | must be literally `true`                                                                                                                                                      |

**201** `AuthResult`:

```ts
{ user: UserDto, accessToken: string, accessTokenExpiresAt: string /*ISO*/,
  refreshToken: string, refreshTokenExpiresAt: string /*ISO*/ }
UserDto = { id, name, email, phone: string|null, homeCityCode: string|null, role: 'USER'|'ADMIN', createdAt,
            phoneVerifiedAt: string|null /* set when `phone` was confirmed with a one-time code, §3.13 */ }
```

Side effects: records two consents (`account`, `group-booking-data-sharing`) with `POLICY_VERSION` and an HMAC of the
client IP (key derived from `IDENTITY_HASH_SECRET`); emits `user.registered`.

Errors: `400` (schema or password policy, `details[].path = "password"`), `409 EMAIL_TAKEN`, `429`.

### 3.2 `POST /api/auth/login`: public, 10/min

Body `LoginInput`: `email` (as above), `password` (string 1–128). **200** `AuthResult`.

Errors: `401` "Invalid email or password" (unknown, erased or wrong password; timing is equalised with a dummy hash),
`429 TOO_MANY_ATTEMPTS` (sign-in throttling, same answer for registered and unknown emails), `429` rate limit.

### 3.3 `POST /api/auth/refresh`: public, 10/min

Body `RefreshInput`: `refreshToken` (string 20–512). **200** `AuthResult` with a new refresh token (same family).

Errors: `401` "Your session has expired, please sign in again" for unknown, expired, revoked/reused (whole family revoked)
or erased-user tokens.

### 3.4 `POST /api/auth/logout`: public

Body `RefreshInput`. **204**, no body. Revokes that refresh token if it is active; unknown tokens also get 204. The access
token stays valid until it expires.

### 3.5 `GET /api/me`: signed-in

**200** `UserDto`. `401` if the account was erased.

### 3.6 `PATCH /api/me`: signed-in

Body `UpdateProfileInput` (at least one field, else `400 "Nothing to update"`):

| Field          | Type            | Constraints                                                                                             |
| -------------- | --------------- | ------------------------------------------------------------------------------------------------------- |
| `name`         | string?         | `PersonName`                                                                                            |
| `phone`        | string \| null? | `IndianMobile`; `null` clears                                                                           |
| `homeCityCode` | string \| null? | exactly 3 chars, uppercased, must be a known IATA code (else `400`, path `homeCityCode`); `null` clears |

**200** `UserDto`. `401` if erased.

A **verified** number (`phoneVerifiedAt` set) cannot be replaced here: a different `phone` gets `409 PHONE_VERIFIED`
(verify the new number through §3.13 instead). The same number is a no-op; `phone: null` removes the number and its
verification.

> **Note:** `homeCityCode` accepts only a 3-letter code, while every other city field in the API (`CityCode`) also
> accepts names and aliases.

### 3.7 `DELETE /api/me`: signed-in (account erasure)

Body `EraseAccountInput`: `password` (string 1–128). Send `Content-Type: application/json`.

**202** `{"status":"accepted"}`. Identity anonymises the user (including `phone` and `phone_verified_at`, so the number
is free for another account), deletes any pending phone code, revokes every refresh token and withdraws every consent in
one transaction, then emits `user.erased` (groups and notifications erase their copies asynchronously, see
`DATABASE_SCHEMA.md` §6).

Errors: `401` "Incorrect password" (counts towards sign-in throttling), `429 TOO_MANY_ATTEMPTS`, `401` if already erased.

Once groups has processed `user.erased`, every request to groups that carries a token for the erased user id gets
`401 UNAUTHENTICATED` ("This account has been deleted"), on public routes too; groups keeps the id in `erased_users`.
Joins and group creation also re-check inside their transaction, under the same per-user lock the erasure takes.

> **Note:** notifications still checks only the token signature, so an access token issued before erasure keeps working
> there until it expires (up to `ACCESS_TOKEN_TTL_SECONDS`).

### 3.8 `GET /api/me/consents`: signed-in

**200** `ConsentDto[]` (a bare JSON array, oldest first):
`{ id, purpose: 'account'|'group-booking-data-sharing', policyVersion, grantedAt, withdrawnAt: string|null }`.

### 3.9 `POST /api/me/consents/{purpose}/withdraw`: signed-in

`purpose` ∈ `account`, `group-booking-data-sharing` (else `400`). No body. **200** `ConsentDto` (the withdrawn record;
idempotent: a second call returns the latest withdrawal).

Errors: `422 USE_ACCOUNT_DELETION` for `account` (the account consent ends only by deleting the account, §3.7);
`404` if no consent was ever recorded for that purpose.

Effect (F8d): when an active consent was withdrawn, identity emits `user.consent_withdrawn` in the same transaction
(nothing is emitted for a repeated call). For `group-booking-data-sharing`, groups then refuses quote confirmations with
`422 CONSENT_REQUIRED`, cancels the user's unbooked (`CONFIRMED`) requests, releases their simulated commitments,
resets the decision and drops passenger names from every non-`BOOKED` request. Memberships and seats stay. `BOOKED`
requests were already given to the airline and keep their names. Groups applies the change asynchronously (normally
within a second; longer while groups is unreachable and the relay retries).

### 3.10 `POST /api/me/consents/{purpose}/grant`: signed-in

Gives a consent again (F8d). `purpose` as in §3.9. No body. **201** `ConsentDto` (a new append-only record with the
current `POLICY_VERSION` and a keyed hash of the client IP, as at registration) and `user.consent_granted` is emitted,
after which groups accepts confirmations again. **200** `ConsentDto` (the active record, nothing emitted) when the
consent is already active. Errors: `400` unknown purpose; `401`.

### 3.10 `GET /api/admin/users`: ADMIN (`users:view`)

Query `AdminUserListQuery`: `cursor?` (≤ 200 chars), `limit` (1–100, default 20). Erased users are excluded.
**200** `{ items: UserDto[], nextCursor: string|null }`.

### 3.11 `GET /api/admin/identity-stats`: ADMIN (`users:view`)

**200** `AdminUserStats`: `{ totalUsers, newUsersLast7Days, admins }` (integers, erased users excluded).

### 3.12 `GET /api/.well-known/jwks.json`: public

**200** `{ keys: JWK[] }`, `cache-control: public, max-age=300`.

### 3.13 Phone verification (security review F6): signed-in, 10/min per route

Creating or joining a group needs a verified Indian mobile number (§4.6, §4.7). The flow: send a code, type it, then
refresh the session so the new access token carries `pv: true` (the web app does this right after confirming).
Responses carry only the **masked** number (`+91 98xxxxxx10`); every response is `cache-control: no-store`.

| Endpoint                                  | Body                          | Success                                                                            |
| ----------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| `POST /api/me/phone/verification`         | `{ phone }` (`IndianMobile`)  | **202** `PhoneVerificationChallengeDto`                                            |
| `POST /api/me/phone/verification/resend`  | none                          | **202** `PhoneVerificationChallengeDto` (same number as the pending code)          |
| `GET /api/me/phone/verification`          | none                          | **200** `PhoneVerificationChallengeDto`, **404** when no unexpired code is pending |
| `POST /api/me/phone/verification/confirm` | `{ code }` (exactly 6 digits) | **200** `UserDto` with `phone` and `phoneVerifiedAt` set                           |

`PhoneVerificationChallengeDto = { maskedPhone, expiresAt /*ISO*/, resendAvailableAt /*ISO*/ }`.

Only `+91` numbers of 10 digits starting with 6–9 are accepted (with or without `+91`/`91`/`0`, spaces and hyphens),
so no international SMS can be triggered (toll fraud). Rules (identity, `services/phone-verification.ts`):

| Rule                                                                                  | Value                                     | Refusal                                                                             |
| ------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| Code: 6 digits from the CSPRNG, valid for                                             | 10 minutes                                | `422 CODE_EXPIRED`                                                                  |
| Wrong codes per code (counted before comparing, so parallel guesses cannot exceed it) | 5, then the code is dead                  | `422 INCORRECT_CODE` (`details: { attemptsLeft }`), then `422 TOO_MANY_WRONG_CODES` |
| Time between two sends to one account                                                 | 60 s                                      | `429 RESEND_COOLDOWN` (`details: { retryAfterSeconds }`, `retry-after` header)      |
| Sends per account per 24 h (number hopping)                                           | 5                                         | `429 TOO_MANY_CODES`                                                                |
| Sends per number per 24 h, across accounts (bombing one phone)                        | 5                                         | `429 TOO_MANY_CODES`                                                                |
| Sends per client IP per 24 h (account farming)                                        | 30 (`PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY`) | `429 TOO_MANY_CODES`                                                                |
| A verified number belongs to one active account                                       | unique                                    | `409 PHONE_IN_USE` (never says which account)                                       |
| Number already verified on the caller's account                                       |                                           | `409 PHONE_ALREADY_VERIFIED`                                                        |
| No pending code (confirm or resend)                                                   |                                           | `422 NO_PENDING_CODE`                                                               |
| SMS could not be sent (always in production today, see below)                         |                                           | `503 SMS_UNAVAILABLE`                                                               |

The three daily caps are counted in one transaction: when one refuses, none is used up. The code is stored only as
`HMAC-SHA256(key, user id, number, code)` with a key derived (HKDF) from `PHONE_OTP_SECRET`, and compared in constant
time; it is never logged in production and never returned by the API. A new code replaces the previous one.

**SMS delivery.** Behind the `SmsSender` port there is only a log-only adapter. In production it sends nothing, logs
the masked number and answers `503 SMS_UNAVAILABLE`, so the feature cannot be used until a real adapter exists.
Application-to-person SMS in India must go through a provider registered on a telecom operator's DLT platform (TRAI's
commercial-communication regulations), with a registered sender ID and an approved OTP template; that registration and
adapter are needed before launch. In development the adapter prints the code in the identity terminal and keeps the
last code per number in memory for `GET /dev/sms-outbox/latest?phone=` on identity itself, which exists only when
`NODE_ENV` is not `production`, answers only connections from the same machine (socket address, not
`x-forwarded-for`), and is not in the gateway route table. The seed script, the Playwright helpers and the system test
read codes from it.

---

## 4. Groups endpoints

### 4.1 Shared response shapes

**`GroupDto`** (`packages/contracts/src/groups.ts`):

| Field                                                     | Type                                                                          | Notes                                                                                                                         |
| --------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`, `title`                                             | string                                                                        |                                                                                                                               |
| `originCode`, `destinationCode`                           | string                                                                        | IATA                                                                                                                          |
| `travelDate`                                              | string                                                                        | `YYYY-MM-DD`                                                                                                                  |
| `returnDate`, `preferredAirline`                          | string \| null                                                                |                                                                                                                               |
| `minGroupSize`, `targetSize`, `seatsTaken`, `memberCount` | number                                                                        | `seatsTaken` = seats held by active members                                                                                   |
| `estimatedIndividualFare`                                 | number \| null                                                                | paise per seat, estimate                                                                                                      |
| `individualFareBasis`                                     | string \| null                                                                | where the estimate came from                                                                                                  |
| `individualFareObservedAt`                                | string \| null                                                                | `YYYY-MM-DD`                                                                                                                  |
| `fareEstimateHasBasis`                                    | boolean                                                                       | false when an estimate exists without a basis                                                                                 |
| `targetGroupFare`                                         | number \| null                                                                | paise per seat, target estimate (not a quote)                                                                                 |
| `bookingDeadline`, `createdAt`                            | string                                                                        | ISO instant                                                                                                                   |
| `status`                                                  | string                                                                        | `GATHERING`, `MIN_REACHED`, `REQUESTING_QUOTES`, `QUOTE_RECEIVED`, `PASSENGER_CONFIRMATION`, `BOOKING_CONFIRMED`, `CANCELLED` |
| `isDemo`                                                  | boolean                                                                       | seeded/demo data flag                                                                                                         |
| `fareEstimate`                                            | `FareBreakdownDto` \| null                                                    | for the caller's seats (1 if not a member); null unless both an individual estimate and a group fare are known                |
| `fareBasis`                                               | `'QUOTE'` \| `'ESTIMATE'` \| null                                             | `QUOTE` when the active airline quote was used                                                                                |
| `myMembership`                                            | `{ seats, status, quoteDecision }` \| null, **omitted** for anonymous callers | null = signed in but not a member                                                                                             |
| `activeQuote`                                             | object \| null, **omitted** when not loaded                                   | quote terms (see `QuoteDto` minus `groupId`, `seatsOffered`, `status`, `createdAt`)                                           |

`FareBreakdownDto`: `{ seats, individualFareTotal, groupFareTotal, platformFeeTotal, feeTax, totalPayable,
estimatedSaving, isSaving }` (paise).

Every groups endpoint that returns `GroupDto` loads the active quote, including search, featured and the admin list, so
`fareEstimate`/`fareBasis` are the same for a group in a list and on its detail page (`QUOTE` when an airline quote is
active, else `ESTIMATE` from `targetGroupFare`). List items therefore also carry `activeQuote`. (Search and featured only
return joinable groups, which normally have no active quote.)

**`QuoteDto`**: `{ id, groupId, airline, flightDetails, farePerSeat, seatsOffered, validUntil, conditions,
baseFarePerSeat, taxesAndFeesPerSeat, depositPercentBps, balanceDueAt, nameSubmissionDeadline, cancellationTerms,
flightNumber, bestIndividualFareAtQuote, bestIndividualFareObservedAt, status: 'ACTIVE'|'SUPERSEDED'|'EXPIRED', createdAt }`
(optional terms are `null` when not given). From `validUntil` on a quote is no longer the group's `activeQuote`
and responses to it get `422 QUOTE_EXPIRED`; an hourly job then records its status as `EXPIRED` (reads never write).

**`BookingRequestDto`**: `{ id, groupId, quoteId, userId, seats, status: 'CONFIRMED'|'DECLINED'|'BOOKED'|'CANCELLED',
paymentStatus: 'NONE'|'SIMULATED', farePerSeat, groupFareTotal, platformFeeTotal, feeTax, totalPayable,
individualFareTotal: number|null, estimatedSaving: number|null, createdAt, updatedAt,
group: { title, originCode, destinationCode, travelDate, status } }`. `SIMULATED` means a commitment was recorded; **no
money moves** (`SimulatedCommitmentProvider`). `AdminBookingDto` adds `passengerNames: string[] | null`.

### 4.2 `GET /api/groups/search`: public (optional auth)

Query `SearchGroupsQuery`:

| Field           | Type    | Constraints                                                                                                                                                                                  |
| --------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `from`, `to`    | string  | `CityCode`                                                                                                                                                                                   |
| `date`          | string  | `IsoDate`                                                                                                                                                                                    |
| `returnDate`    | string? | `IsoDate`                                                                                                                                                                                    |
| `seats`         | int?    | 1–9; default 1 (groups must have at least this many free seats)                                                                                                                              |
| `toleranceDays` | int?    | 0–3 (`400` above 3); if omitted the server uses `MATCH_TOLERANCE_DAYS` (default 0); an explicit value, including 0, is honoured. The contract has no default, so the two cases stay distinct |

Returns open groups (status `GATHERING`, `MIN_REACHED` or `REQUESTING_QUOTES`, booking deadline in the future) on that
route whose travel date is within the tolerance. Both trip types are returned: a one-way search also gets return-trip
groups (a traveller can fly out with them), and a return search also gets one-way groups. When `returnDate` is sent, a
return-trip group must have its return date within the tolerance too. Sorted by closest travel date, then the trip type
asked for, then fullest group. Demo groups are included (check `isDemo`). The duplicate check on `POST /groups` stays
strict: there a one-way and a return trip on the same date are different groups.

**200** `{ groups: GroupDto[] }`.

### 4.3 `GET /api/groups/featured`: public (optional auth)

Query `limit` (1–24, default 6). Open, not-full groups with a future deadline, ordered by `seatsTaken` desc, then travel
date, then creation time. Demo groups are not filtered out. **200** `{ groups: GroupDto[] }`.

### 4.4 `GET /api/groups/{id}`: public (optional auth)

**200** `GroupDto` with `activeQuote` (object or null) and, when signed in, `myMembership`. `404` if not found.

### 4.5 `GET /api/groups/{id}/members`: public (optional auth)

**200** `GroupMembersDto`: `{ count: number, members?: [{ displayName, seats, joinedAt }] }`. `count` is the number of
active members (not seats). `members` is included only for active members of that group and for ADMIN; `displayName` is
"First L." when the member opted in to sharing their name, otherwise "Traveller". No contact details. `404` if not found.

### 4.6 `POST /api/groups`: signed-in (`group:create`), Idempotency-Key supported

Body `CreateGroupInput`:

| Field                           | Type            | Constraints                                                                            |
| ------------------------------- | --------------- | -------------------------------------------------------------------------------------- |
| `title`                         | string?         | trimmed, 3–80; default "Origin → Destination" city names                               |
| `originCode`, `destinationCode` | string          | `CityCode`; must differ                                                                |
| `travelDate`                    | string          | `IsoDate`                                                                              |
| `returnDate`                    | string \| null? | `IsoDate`, ≥ `travelDate`                                                              |
| `seats`                         | int             | 1–9                                                                                    |
| `preferredAirline`              | string \| null? | trimmed, 2–60                                                                          |
| `maxAcceptableFare`             | int             | `Paise`, > 0 (stored on the creator's membership)                                      |
| `referenceIndividualFare`       | int \| null?    | `Paise`; becomes `estimatedIndividualFare` with basis "Reported by the group creator…" |
| `contactPhone`                  | string          | `IndianMobile` (required here)                                                         |
| `shareNameWithGroup`            | boolean?        | default false                                                                          |

**201** `GroupDto` (creator is the first member; `myMembership` and `activeQuote: null` set). The group gets
`minGroupSize = DEFAULT_MIN_GROUP_SIZE` (10) and `targetSize = DEFAULT_TARGET_SIZE` (40). Emits `group.created` and
`group.member_joined`.

Errors:

| HTTP    | reason                        | When                                                                                                                                    |
| ------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 422     | `TRAVEL_DATE_IN_PAST`         | travel date before today (IST)                                                                                                          |
| 422     | `TRAVEL_DATE_BEYOND_HORIZON`  | travel or return date after today + `MAX_BOOKING_HORIZON_DAYS` (330)                                                                    |
| 422     | `GROUP_FULL`                  | `seats` > default target size                                                                                                           |
| 422     | `TOO_MANY_SEATS`              | `seats` above the per-member cap (see §4.7)                                                                                             |
| 422     | `TOO_MANY_ACTIVE_GROUPS`      | the creator is already an active member of `MAX_ACTIVE_GROUPS_PER_USER` (3) open groups                                                 |
| 403     | `PHONE_VERIFICATION_REQUIRED` | the token has no `pv: true` (no verified mobile number, §3.13) while `REQUIRE_PHONE_VERIFICATION` is on (default)                       |
| 422     | `TRAVEL_TOO_SOON`             | no valid booking deadline (see §1.8)                                                                                                    |
| 409     | `MATCHING_GROUP_EXISTS`       | a non-demo open group with the same route, exact date, same return date and enough free seats exists; `details: { groupIds: string[] }` |
| 409/422 | `IDEMPOTENCY_*`               | see §1.6                                                                                                                                |

### 4.7 `POST /api/groups/{id}/join`: signed-in (`group:join`), Idempotency-Key supported

Body `JoinGroupInput`: `seats` (1–9, required), `shareNameWithGroup` (boolean, default false), `contactPhone`
(`IndianMobile`, optional).

**200** (not 201) `GroupDto` with `myMembership` and `activeQuote`. Seats are taken with one conditional `UPDATE`, so
concurrent joins cannot overbook. May move the group `GATHERING → MIN_REACHED` automatically. Emits
`group.member_joined`. `group.status_changed` is emitted only for the group's **first** arrival at `MIN_REACHED`
(stamped in `travel_groups.min_reached_at`); later automatic `GATHERING ⇄ MIN_REACHED` flips are written to the status
history without an event, so join/leave loops cannot notify every member (security review F7). Admin-made transitions
always emit. A user who left this group cannot join it again for `REJOIN_COOLDOWN_HOURS` (default 24).

Errors: `403 PHONE_VERIFICATION_REQUIRED` (as for §4.6; checked first); `404`; `409 ALREADY_MEMBER`;
`422 GROUP_CLOSED` (status not joinable), `422 DEADLINE_PASSED`, `422 GROUP_FULL`;
`422 TOO_MANY_SEATS`; `422 TOO_MANY_ACTIVE_GROUPS`; `422 REJOIN_COOLDOWN` (left this group less than
`REJOIN_COOLDOWN_HOURS` ago); idempotency errors.

Anti-squatting limits (security review F6; they apply to the creator at `POST /groups` too):

| Limit                                                                                          | Default | Refusal                      |
| ---------------------------------------------------------------------------------------------- | ------- | ---------------------------- |
| `MAX_SEATS_PER_MEMBER`: seats one member may hold in one group                                 | 6       | `422 TOO_MANY_SEATS`         |
| `MAX_MEMBER_SHARE_BPS`: share of `targetSize` one member may hold (never capped below 2)       | 2500    | `422 TOO_MANY_SEATS`         |
| `MAX_ACTIVE_GROUPS_PER_USER`: active memberships in groups not `BOOKING_CONFIRMED`/`CANCELLED` | 3       | `422 TOO_MANY_ACTIVE_GROUPS` |

The effective seat cap is `min(MAX_SEATS_PER_MEMBER, max(2, floor(targetSize × MAX_MEMBER_SHARE_BPS / 10000)))`: 6 seats
in a 40-seat group, 2 in an 8-seat group. A user's joins and creations take a per-user advisory lock, so parallel
requests cannot pass the active-groups cap. Creating and joining also need a verified mobile number (one per active
account, §3.13), so seats cannot be spread over throwaway accounts. A refundable deposit (which needs a real payment
gateway) is still open; until then a verified person can still hold up to the caps above without paying.

> **Note:** the domain also defines `INVALID_SEATS`, but zod rejects bad `seats` with `400` first, so that reason is
> unreachable through the API.

### 4.8 `POST /api/groups/{id}/leave`: signed-in (`group:leave`), Idempotency-Key supported

No body. **200** `GroupDto` with `myMembership: null`. Releases the seats, cancels the member's `CONFIRMED` booking
requests (simulated commitments released), may move `MIN_REACHED → GATHERING` (silently: history only, no
`group.status_changed`). Emits `group.member_left`. The member may rejoin this group after `REJOIN_COOLDOWN_HOURS`.

Errors: `404`; `422 NOT_A_MEMBER`; `422 BOOKING_LOCKED` (status `BOOKING_CONFIRMED`, or the member holds a request an
admin already marked `BOOKED`; nothing changes); `422 GROUP_CLOSED` (the group was cancelled: "This group was cancelled;
there is nothing to leave").

### 4.9 `POST /api/groups/{id}/quote-response`: signed-in (`quote:respond`), Idempotency-Key supported

Body `RespondToQuoteInput` (discriminated on `decision`):

```ts
{ decision: 'CONFIRM', passengers: [{ fullName: GovernmentIdName }] /*1–9*/, namesMatchGovernmentId: true }
| { decision: 'REJECT' }
```

`passengers.length` must equal the member's seats (else `400`, path `passengers`).

**200** `BookingRequestDto`. A fare snapshot from the active quote is stored; `CONFIRM` records a simulated commitment
for `totalPayable`. Responding again to the same quote replaces the earlier response, unless the request is already
`BOOKED`. Emits `group.quote_responded`.

Errors: `404`; `403` not an active member; `422 CONSENT_REQUIRED` (`CONFIRM` only: the caller withdrew the
`group-booking-data-sharing` consent, see §3.9; `REJECT` still works); `422 BOOKING_LOCKED` (group `BOOKING_CONFIRMED`, or the member holds a `BOOKED`
request; applies to both `CONFIRM` and `REJECT`, and the request and its names stay unchanged); `422 QUOTE_RESPONSE_CLOSED`
(status not `QUOTE_RECEIVED`/`PASSENGER_CONFIRMATION`); `422 NO_ACTIVE_QUOTE`; `422 QUOTE_EXPIRED` (`validUntil` passed);
idempotency errors. `QUOTE_EXPIRED` is also returned after a read has already marked the quote `EXPIRED`.

### 4.10 `GET /api/me/groups`: signed-in

**200** `{ groups: GroupDto[] }`: the caller's active memberships, newest join first, each with `myMembership`,
`activeQuote` and a fare breakdown for the member's seats.

### 4.11 `GET /api/me/bookings`: signed-in

**200** `{ bookings: BookingRequestDto[] }`, newest first, at most 200.

### 4.12 `POST /api/bookings/{id}/cancel`: signed-in (owner only), Idempotency-Key supported

No body. **200** `BookingRequestDto`. Cancels a `CONFIRMED` request, releases the commitment and resets the member's
decision if it was for the active quote. Already `CANCELLED` → returns it unchanged (200).

Errors: `404` (not found or not the caller's, so ids cannot be probed); `422 BOOKING_LOCKED` (request `BOOKED` or group
`BOOKING_CONFIRMED`; the message says refunds follow airline group-fare rules and are handled by support. This reason
was `REFUND_POLICY_OFFLINE` before 2026-12-12); `422 BOOKING_NOT_ACTIVE` (e.g. `DECLINED`).

### 4.13 `GET /api/admin/groups`: ADMIN (`group:update`)

Query `ListGroupsQuery`: `status?` (one of the seven statuses), `cursor?`, `limit` (1–100, default 20).
**200** `AdminGroupsPage`: `{ groups: GroupDto[], nextCursor: string|null }` (with `activeQuote`, no `myMembership`).

### 4.14 `PATCH /api/admin/groups/{id}`: ADMIN (`group:update`)

Body `UpdateGroupInput` (at least one field):

| Field                                        | Type            | Constraints                                                           |
| -------------------------------------------- | --------------- | --------------------------------------------------------------------- |
| `title`                                      | string?         | 3–80                                                                  |
| `minGroupSize`, `targetSize`                 | int?            | 2–500                                                                 |
| `estimatedIndividualFare`, `targetGroupFare` | int \| null?    | `Paise`                                                               |
| `bookingDeadline`                            | string?         | `IsoDateTime`; in the future and ≤ 23:59 IST on the day before travel |
| `isDemo`                                     | boolean?        |                                                                       |
| `individualFareBasis`                        | string \| null? | 1–200                                                                 |
| `individualFareObservedAt`                   | string \| null? | `IsoDate`                                                             |

Changing `estimatedIndividualFare` without sending `individualFareBasis` clears the basis and observed date.
**200** `GroupDto` (with `activeQuote`). May apply the automatic `GATHERING ⇄ MIN_REACHED` rule.

Errors: `404`; `422 GROUP_CLOSED` (the group is `BOOKING_CONFIRMED` or `CANCELLED`: no field can be edited);
`422 TARGET_BELOW_SEATS_TAKEN`; `422 MIN_ABOVE_TARGET`; `422 DEADLINE_IN_PAST` (`bookingDeadline` not in the future);
`422 DEADLINE_AFTER_TRAVEL`. `minGroupSize ≥ 2` is also enforced by the database (`travel_groups_sizes_check`).

### 4.15 `POST /api/admin/groups/{id}/status`: ADMIN (`group:update-status`)

Body `UpdateStatusInput`: `status` (one of the seven), `note?` (trimmed, ≤ 500).

Allowed manual transitions (`packages/domain/src/group-status.ts`):

| From                             | To                                                         |
| -------------------------------- | ---------------------------------------------------------- |
| `GATHERING`                      | `MIN_REACHED`, `CANCELLED`                                 |
| `MIN_REACHED`                    | `REQUESTING_QUOTES`, `GATHERING`, `CANCELLED`              |
| `REQUESTING_QUOTES`              | `QUOTE_RECEIVED`, `CANCELLED`                              |
| `QUOTE_RECEIVED`                 | `PASSENGER_CONFIRMATION`, `REQUESTING_QUOTES`, `CANCELLED` |
| `PASSENGER_CONFIRMATION`         | `BOOKING_CONFIRMED`, `REQUESTING_QUOTES`, `CANCELLED`      |
| `BOOKING_CONFIRMED`, `CANCELLED` | none (final)                                               |

Side effects: → `REQUESTING_QUOTES` supersedes the active quote, resets decisions and cancels its confirmations;
→ `CANCELLED` cancels all confirmed requests; → `BOOKING_CONFIRMED` marks confirmed requests `BOOKED` (requests an admin
already booked stay `BOOKED` and their members are kept) and marks every other active member `DROPPED` (seats
released). Emits `group.status_changed`.

**200** `GroupDto` (with `activeQuote`). Errors: `404`; `422 INVALID_TRANSITION`; `422 MIN_NOT_REACHED`;
`422 NO_ACTIVE_QUOTE` (→ `QUOTE_RECEIVED`/`PASSENGER_CONFIRMATION`/`BOOKING_CONFIRMED` without a quote); `422 QUOTE_EXPIRED`
(the same moves when the latest quote has expired: add a new quote); `422 NO_CONFIRMED_PASSENGERS`
(→ `BOOKING_CONFIRMED` with nobody confirmed).

### 4.16 `POST /api/admin/groups/{id}/quotes`: ADMIN (`quote:create`), Idempotency-Key supported

Body `CreateQuoteInput`:

| Field                                                                    | Type    | Constraints                                            |
| ------------------------------------------------------------------------ | ------- | ------------------------------------------------------ |
| `airline`                                                                | string  | trimmed, 2–60                                          |
| `flightDetails`                                                          | string? | ≤ 200                                                  |
| `farePerSeat`                                                            | int     | `Paise`, > 0, all-inclusive airline fare per seat      |
| `seatsOffered`                                                           | int?    | 1–500                                                  |
| `validUntil`                                                             | string  | `IsoDateTime`, must be in the future                   |
| `conditions`, `cancellationTerms`                                        | string? | ≤ 2000                                                 |
| `baseFarePerSeat`, `taxesAndFeesPerSeat`                                 | int?    | `Paise`; if both given, they must sum to `farePerSeat` |
| `depositPercentBps`                                                      | int?    | 0–10000                                                |
| `balanceDueAt`, `nameSubmissionDeadline`, `bestIndividualFareObservedAt` | string? | `IsoDateTime`                                          |
| `flightNumber`                                                           | string? | 2–12                                                   |
| `bestIndividualFareAtQuote`                                              | int?    | `Paise`                                                |

**201** `QuoteDto`. Supersedes any active quote (members must decide again; their confirmations are cancelled). If the
group is `REQUESTING_QUOTES` it moves to `QUOTE_RECEIVED`. Emits `group.quote_added` (and `group.status_changed`).

Errors: `404`; `422 QUOTE_NOT_ALLOWED` (status not `REQUESTING_QUOTES`, `QUOTE_RECEIVED` or `PASSENGER_CONFIRMATION`);
`422 QUOTE_ALREADY_EXPIRED`.

### 4.17 `GET /api/admin/groups/{id}/passengers`: ADMIN (`passengers:view`)

**200** `{ passengers: PassengerDto[] }`, all members ever (active, left, dropped), oldest first:
`{ memberId, userId, fullName, contactPhone, seats, status: 'ACTIVE'|'LEFT'|'DROPPED', quoteDecision, maxAcceptableFare,
joinedAt, passengerNames: string[]|null }`. `passengerNames` come from the member's `CONFIRMED`/`BOOKED` request for the
active quote. `404` if the group does not exist.

> **Note:** `fullName` is the `name` claim from the member's access token at join time, not a government-ID name. The
> `{ passengers: [...] }` wrapper has no zod schema in `@ft/contracts` (only `PassengerDto` does).

### 4.18 `GET /api/admin/bookings`: ADMIN (`bookings:manage`)

Query `AdminBookingsQuery`: `status?` (booking status), `groupId?` (UUID), `limit` (1–200, default 50).
**200** `{ bookings: AdminBookingDto[] }`, newest first.

### 4.19 `PATCH /api/admin/bookings/{id}`: ADMIN (`bookings:manage`)

Body `UpdateBookingStatusInput`: `status` (`CONFIRMED`, `DECLINED`, `BOOKED`, `CANCELLED`). Allowed: `CONFIRMED →
BOOKED|CANCELLED`, `BOOKED → CANCELLED`. Same status → no-op 200. **200** `AdminBookingDto`. Status writes are conditional
on the status read (`UPDATE … WHERE status = <from>`). Once a request is `BOOKED` the member can no longer respond, leave
or cancel (`422 BOOKING_LOCKED`).
Errors: `404`; `422 INVALID_TRANSITION`; `409 BOOKING_CHANGED` (the row changed under the lock, which should not happen).

### 4.20 `GET /api/admin/group-stats`: ADMIN (`analytics:view`)

Query `includeDemo` (`"true"`/`"false"`, default false). **200** `AdminStatsDto`:
`{ activeGroups, totalGroups, passengersGrouped, groupsByStatus: Record<status, number>, popularRoutes: [{ originCode,
destinationCode, groups, seats }] (top 5, excluding cancelled), conversion: { created, reachedMinimum, quoted, booked },
groupsCreatedPerWeek: [{ weekStart /*Monday, IST*/, count }] (8 weeks, oldest first) }`.

### 4.21 `GET /api/admin/overview`: ADMIN (`analytics:view`), served by the gateway

The gateway verifies the token itself, then calls identity and groups `/admin/stats` in parallel with the caller's token.
**200** `{ users: AdminUserStats, groups: AdminStatsDto }` (groups stats exclude demo data). If either call fails →
`503 UPSTREAM_UNAVAILABLE`.

> **Note:** there is no zod contract for the overview response.

---

## 5. Notifications endpoints

`NotificationDto`: `{ id, type, title, body, link: string|null /* web path such as /groups/<id> */, groupId: string|null,
readAt: string|null, createdAt }`. `type` ∈ `WELCOME, GROUP_CREATED, MEMBER_JOINED, MEMBER_LEFT, STATUS_CHANGED,
QUOTE_ADDED, QUOTE_RESPONDED`.

| Method + path                       | Auth      | Request                                                                                           | Success                                                                            |
| ----------------------------------- | --------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `GET /api/notifications`            | signed-in | query `unreadOnly` (`"true"`/`"false"` only, default false), `cursor?`, `limit` 1–50 (default 20) | **200** `{ items: NotificationDto[], unreadCount: int, nextCursor: string\|null }` |
| `POST /api/notifications/read-all`  | signed-in | none                                                                                              | **200** `{ updated: int }`                                                         |
| `POST /api/notifications/{id}/read` | signed-in | none                                                                                              | **200** `NotificationDto` (first read time is kept)                                |

Errors: `401`; `400` invalid cursor or id; `404` when the notification does not exist **or** belongs to someone else.

---

## 6. Internal APIs (not reachable through the gateway)

### 6.1 `POST /internal/events` (groups and notifications)

Producers (identity, groups) write events to their `outbox_events` table in the same transaction as the business change.
A relay delivers each event to every URL in `EVENT_SUBSCRIBERS`.

| Item                  | Value                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body                  | JSON envelope `{ id: uuid, type, occurredAt: ISO (UTC, Z), source: 1–40 chars, payload }` validated by `DomainEvent`                                                                                                                                                                                                                                                                                            |
| Signature header      | `x-ft-signature: t=<unix ms>,v2=<base64url Ed25519 signature by the producer's EVENT_SIGNING_KEY of "FlyTogether event signature v2\n" + t + "\n" + raw body>` (F9)                                                                                                                                                                                                                                             |
| Verification          | regex `^t=(\d{1,16}),v2=([A-Za-z0-9_-]{86})$`, timestamp within **±5 minutes**, Ed25519 verify with the producers' **public** keys over the **raw** body bytes; the old `v1` (HMAC) header is refused                                                                                                                                                                                                           |
| Success               | **200** `{ "ok": true, "duplicate": boolean }` (`duplicate: true` when the event id was already processed)                                                                                                                                                                                                                                                                                                      |
| Errors                | `401` no configured public key verifies the signature, or the key that does belongs to another producer than `source` (F9); `400` body not JSON or not a valid `DomainEvent`; `403` `source` may not produce that type                                                                                                                                                                                          |
| Exactly-once handling | the consumer inserts the event id into `processed_events` and runs the handler in the same transaction                                                                                                                                                                                                                                                                                                          |
| Relay                 | polls every 500 ms, batches of 50, claimed with `FOR UPDATE SKIP LOCKED` and a 30 s lease, 5 s HTTP timeout. An event is marked published only when **all** subscribers return 2xx. On failure: retry after `min(10 min, 2^min(attempts,10) s)`; dead-lettered (`dead_at`) after 15 attempts and never retried automatically. If `EVENT_SUBSCRIBERS` is empty the relay does not start and events stay pending. |

Subscribers in `docker-compose.yml`: identity → notifications and groups; groups → notifications. Identity has no
consumer endpoint. Consumers verify with `EVENT_VERIFY_KEYS` (`source:<public key>` pairs, F9): groups holds identity's
public key, notifications holds identity's and groups' public keys; no consumer holds a key that can sign. In groups the endpoint is mounted only when `eventVerifyKeys` is passed
(always in `main.ts`). Dedupe rows are purged after `PROCESSED_EVENTS_RETENTION_DAYS` (35) and dead letters after
`DEAD_LETTER_RETENTION_DAYS` (30), see `docs/DEPLOYMENT_GUIDE.md`.

### 6.2 Events (`packages/contracts/src/events.ts`)

Common group payload fields: `groupId`, `route` (e.g. `"BLR → DEL"`), `recipientUserIds: string[]`.

| Type                                              | Producer                                               | Payload (besides common fields)                                                                             | Consumers and effect                                                                                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `user.registered`                                 | identity (register, bootstrap admin)                   | `userId`, `name`, `recipientUserIds` (no `groupId`/`route`)                                                 | notifications: `WELCOME` to `userId`                                                                                                                                                                                           |
| `user.erased`                                     | identity (`DELETE /me`)                                | `userId`, `recipientUserIds` (always `[]`)                                                                  | groups: record the id in `erased_users`, mark active memberships `LEFT` (seats released, unbooked requests cancelled), anonymise members, drop unbooked passenger names, emit no event; notifications: delete the user's inbox |
| `user.consent_withdrawn` / `user.consent_granted` | identity (`/me/consents/{purpose}/withdraw` / `grant`) | `userId`, `purpose`, `version` (per user and purpose: registration 1, +1 per change; no `recipientUserIds`) | groups: store the newest state in `user_consents` (older versions ignored); on a `group-booking-data-sharing` withdrawal cancel unbooked requests and drop their names; notifications: ignored                                 |
| `group.created`                                   | groups                                                 | `createdBy`, `travelDate`                                                                                   | notifications: `GROUP_CREATED` to `createdBy`                                                                                                                                                                                  |
| `group.member_joined`                             | groups                                                 | `userId`, `seats`, `seatsTaken`, `targetSize`                                                               | notifications: `MEMBER_JOINED` to `userId` only                                                                                                                                                                                |
| `group.member_left`                               | groups                                                 | `userId`, `seats`, `seatsTaken`, `targetSize`                                                               | notifications: `MEMBER_LEFT` to `userId` only                                                                                                                                                                                  |
| `group.status_changed`                            | groups                                                 | `from`, `to`, `note: string\|null`                                                                          | notifications: `STATUS_CHANGED` to every id in `recipientUserIds`. Emitted for admin transitions and for the first automatic `MIN_REACHED` only                                                                                |
| `group.quote_added`                               | groups                                                 | `quoteId`, `airline`, `farePerSeat` (paise), `validUntil` (ISO)                                             | notifications: `QUOTE_ADDED` to every id in `recipientUserIds`                                                                                                                                                                 |
| `group.quote_responded`                           | groups                                                 | `quoteId`, `userId`, `decision: 'CONFIRM'\|'REJECT'`                                                        | notifications: `QUOTE_RESPONDED` to `userId` only                                                                                                                                                                              |

> **Note:** for `member_joined`, `member_left` and `quote_responded` the producer fills `recipientUserIds` with all active
> members, but notifications ignores it and notifies only `userId`. Either the field or the consumer is out of step.

---

## 7. curl examples

The values below are illustrative. `$TOKEN` is an access token, `$ADMIN_TOKEN` an ADMIN access token.

**Register**

```bash
curl -sS -X POST http://localhost:4000/api/auth/register \
  -H 'content-type: application/json' \
  -d '{"name":"Asha Rao","email":"asha@example.com","password":"long enough pass phrase 42",
       "phone":"98765 43210","acceptTerms":true}'
# 201 { "user": {...}, "accessToken": "...", "accessTokenExpiresAt": "...",
#       "refreshToken": "...", "refreshTokenExpiresAt": "..." }
```

**Search** (city names are accepted; `toleranceDays` omitted → server default)

```bash
curl -sS 'http://localhost:4000/api/groups/search?from=Bengaluru&to=DEL&date=2027-02-14&seats=2' \
  -H "authorization: Bearer $TOKEN"    # optional; adds myMembership
# 200 { "groups": [ GroupDto, ... ] }
```

**Join** (safe to retry with the same key and the same body)

```bash
curl -sS -X POST "http://localhost:4000/api/groups/$GROUP_ID/join" \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -H 'idempotency-key: join-7f3c1a2e' \
  -d '{"seats":2,"shareNameWithGroup":true}'
# 200 GroupDto   (a replay adds the header: idempotent-replayed: true)
```

**Admin: add an airline quote** (₹4,500 per seat = 450000 paise)

```bash
curl -sS -X POST "http://localhost:4000/api/admin/groups/$GROUP_ID/quotes" \
  -H "authorization: Bearer $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"airline":"IndiGo","flightNumber":"6E 2134","farePerSeat":450000,
       "baseFarePerSeat":390000,"taxesAndFeesPerSeat":60000,"depositPercentBps":2500,
       "validUntil":"2027-01-20T18:00:00+05:30","nameSubmissionDeadline":"2027-01-25T18:00:00+05:30"}'
# 201 QuoteDto   (group must be REQUESTING_QUOTES, QUOTE_RECEIVED or PASSENGER_CONFIRMATION)
```
