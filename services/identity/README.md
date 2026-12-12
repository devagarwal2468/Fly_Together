# identity service (`@ft/identity-service`, port 4001)

Owns user accounts and authentication for FlyTogether India: registration, login, EdDSA access
tokens, the JWKS other services verify against, refresh-token rotation, the user's own profile,
consent records and erasure (DPDP Act 2023), and the admin user directory.

Data it owns: `users`, `refresh_tokens`, `consents`, `outbox_events` (see `src/db/schema.ts`,
migrations in `drizzle/`).

## Endpoints

| Method & path                           | Auth   | Result                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /auth/register`                   | –      | `201 AuthResult`. Body `RegisterInput` (`acceptTerms: true` required). Records consents `account` and `group-booking-data-sharing`, emits `user.registered`. Duplicate email → `409 CONFLICT` reason `EMAIL_TAKEN`.                                                                                                                                  |
| `POST /auth/login`                      | –      | `200 AuthResult`. Wrong email or password → `401` "Invalid email or password" (same body either way; unknown emails still run an argon2 verify on a dummy hash). Throttled (5 failures per email and client IP, or 50 per email, in 15 min) → `429 RATE_LIMITED` reason `TOO_MANY_ATTEMPTS` for 15 min, identical for registered and unknown emails. |
| `POST /auth/refresh`                    | –      | Body `{ refreshToken }`. Rotates: old token revoked, `replaced_by_id` set, new token in the same family. Presenting a revoked token = reuse → whole family revoked, `401`.                                                                                                                                                                           |
| `POST /auth/logout`                     | –      | Body `{ refreshToken }`. Revokes it. Always `204` (idempotent).                                                                                                                                                                                                                                                                                      |
| `GET /me`                               | Bearer | `UserDto` of the caller.                                                                                                                                                                                                                                                                                                                             |
| `PATCH /me`                             | Bearer | `UpdateProfileInput` (name, phone, homeCityCode checked with `isKnownCityCode`).                                                                                                                                                                                                                                                                     |
| `DELETE /me`                            | Bearer | Body `{ password }`. Anonymises the account, revokes all refresh tokens, withdraws consents, replaces the name in the user's earlier outbox events, emits `user.erased`. `202`. Wrong password → `401`.                                                                                                                                              |
| `GET /me/consents`                      | Bearer | The caller's `ConsentDto[]`.                                                                                                                                                                                                                                                                                                                         |
| `POST /me/consents/:purpose/grant`      | Bearer | Gives a withdrawn consent again: new append-only record, emits `user.consent_granted`. `201`, or `200` when already active (F8d).                                                                                                                                                                                                                    |
| `POST /me/consents/:purpose/withdraw`   | Bearer | Withdraws one purpose (idempotent) and emits `user.consent_withdrawn` when something changed. `account` → `422 BUSINESS_RULE` reason `USE_ACCOUNT_DELETION`.                                                                                                                                                                                         |
| `GET /admin/users?cursor&limit`         | ADMIN  | `{ items: UserDto[], nextCursor }`, newest first, keyset pagination on `(created_at, id)`; erased accounts excluded.                                                                                                                                                                                                                                 |
| `GET /admin/stats`                      | ADMIN  | `{ totalUsers, newUsersLast7Days, admins }` (erased accounts excluded).                                                                                                                                                                                                                                                                              |
| `GET /.well-known/jwks.json`            | –      | Ed25519 public key as JWK with `kid` (RFC 7638 thumbprint), `alg: EdDSA`, `use: sig`.                                                                                                                                                                                                                                                                |
| `GET /health/live`, `GET /health/ready` | –      | Liveness; readiness pings the database.                                                                                                                                                                                                                                                                                                              |

All errors use the shared envelope `{ error: { code, message, reason?, details?, requestId } }`.
Responses under `/auth`, `/me` and `/admin` carry `Cache-Control: no-store`. No response ever
contains a password hash: rows leave the service only through `toUserDto`.

## Security notes

- Passwords: argon2id, m=19456 KiB, t=2, p=1. 15–128 characters (NIST SP 800-63B-4, no
  composition rules), plus a small built-in blocklist (`src/services/password-policy.ts`,
  case-insensitive), the email local part and the service name. The blocklist is hand-curated,
  not a breach corpus.
- Access tokens: EdDSA, `typ: at+jwt`, `iss`/`aud`/`exp`, TTL `ACCESS_TOKEN_TTL_SECONDS`.
  Identity verifies its own tokens with its public key; others use the JWKS.
- Refresh tokens: 32 random bytes (base64url); only the sha256 hex is stored.
- Sign-in throttling (`src/services/login-throttle.ts`, table `login_throttle`): every attempt is
  reserved and counted in one atomic upsert before argon2 runs, and the locks are checked again
  before tokens are issued, so parallel requests cannot exceed the limit. Counters are keyed by
  HMAC(email, client IP) (soft lock: 5 per 15 min) and HMAC(email) (50 per 15 min), so an
  attacker's IP being locked does not lock the owner out elsewhere, and unknown emails are
  throttled exactly like registered ones: same `429 TOO_MANY_ATTEMPTS`, same argon2 cost.
  The client IP is `req.ip`: set `TRUST_PROXY=true` behind the gateway, or every client shares
  the per-email bucket. Registration's `409 EMAIL_TAKEN` still reveals that an email is
  registered (rate-limited at the gateway).
- Consents are append-only (database trigger: no deletes, `withdrawn_at` may be set once).
  `ip_hash` is an HMAC of the client IP with a key derived from `IDENTITY_HASH_SECRET`.

## Configuration

| Variable                        | Default      | Notes                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PORT`                          | `4001`       |                                                                                                                                                                                                                                                                                                                    |
| `DATABASE_URL`                  | –            | Required in production. Without it (dev) PGlite under `PGLITE_DIR/identity`.                                                                                                                                                                                                                                       |
| `PGLITE_DIR`                    | `.data`      | Also holds the generated dev signing key.                                                                                                                                                                                                                                                                          |
| `JWT_PRIVATE_KEY`               | –            | Ed25519 PKCS8 PEM (`\n` escapes accepted). Required in production. In development, generated once and stored at `PGLITE_DIR/identity-keys/ed25519.pem` (mode 0600).                                                                                                                                                |
| `ACCESS_TOKEN_TTL_SECONDS`      | `900`        | 60–3600.                                                                                                                                                                                                                                                                                                           |
| `REFRESH_TOKEN_TTL_DAYS`        | `30`         | Sliding: each rotation issues a fresh 30-day token.                                                                                                                                                                                                                                                                |
| `EVENT_SUBSCRIBERS`             | empty        | Comma-separated `/internal/events` URLs. If empty the relay is not started and events wait in the outbox.                                                                                                                                                                                                          |
| `EVENT_SIGNING_KEY`             | –            | identity's Ed25519 private key for events (PKCS8: one-line base64 DER or PEM). Consumers list only its public half (`identity:<public key>` in `EVENT_VERIFY_KEYS`, F9). Required in production and whenever `EVENT_SUBSCRIBERS` is set; must differ from `JWT_PRIVATE_KEY`; `change-me` placeholders are refused. |
| `IDENTITY_HASH_SECRET`          | dev default  | HKDF root of the consent IP hashes and login-throttle keys (≥ 32 chars, never shared with other services). Production refuses the dev default, the `.env.example` value and anything starting with `change-me` or `dev-only`.                                                                                      |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | –            | Both or neither. Creates an ADMIN on startup if the email is not registered (an existing account is never promoted). The password must pass the policy (it may not contain the email local part); production refuses the `.env.example` placeholder and anything starting with `change-me`.                        |
| `POLICY_VERSION`                | `2026-12-12` | Stored with every consent.                                                                                                                                                                                                                                                                                         |
| `OUTBOX_RETENTION_DAYS`         | `7`          | Published outbox events older than this are deleted by the relay (hourly). 1–365.                                                                                                                                                                                                                                  |
| `DEAD_LETTER_RETENTION_DAYS`    | `30`         | Dead-lettered outbox events are deleted this long after they died (hourly, logged first). 1–365.                                                                                                                                                                                                                   |
| `TRUST_PROXY`                   | `false`      | Set `true` only behind the gateway/load balancer so `req.ip` is the client.                                                                                                                                                                                                                                        |
| `LOG_LEVEL`, `HOST`, `NODE_ENV` |              | From `baseConfigSchema`.                                                                                                                                                                                                                                                                                           |

## Events (transactional outbox, source `identity`)

| Event                                             | When                            | Payload                                                                                                                                                                    |
| ------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user.registered`                                 | registration, admin bootstrap   | `{ userId, name, recipientUserIds: [userId] }`                                                                                                                             |
| `user.erased`                                     | `DELETE /me`                    | `{ userId, recipientUserIds: [] }` — consumers should erase their personal data for this user.                                                                             |
| `user.consent_withdrawn` / `user.consent_granted` | consent withdrawn / given again | `{ userId, purpose, version }`; `version` = rows + withdrawals for that purpose (only grows), computed under a per-user advisory lock so consumers can drop older changes. |

## Scripts

```sh
npm run dev -w @ft/identity-service          # tsx watch
npm run build -w @ft/identity-service        # tsup → dist/main.js
npm run start -w @ft/identity-service        # node dist/main.js
npm run db:generate -w @ft/identity-service  # drizzle-kit generate after schema changes
npx vitest run services/identity             # unit + integration tests
docker build -f services/identity/Dockerfile -t ft-identity .   # from the repo root
```
