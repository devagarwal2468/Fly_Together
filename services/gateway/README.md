# @ft/gateway-service

The only public entry point (port **4000**). Routing, rate limits, CORS, request ids, security
headers, and composition of `GET /api/admin/overview`. Owns no data (see `docs/ARCHITECTURE.md`).

## Routes

| Public path                                                                                                                            | Upstream      | Upstream path                                 |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------- | --------------------------------------------- |
| `/api/auth/*`, `/api/me`, `/api/admin/users[/*]`, `/api/.well-known/jwks.json`                                                         | identity      | same path without `/api`                      |
| `/api/admin/identity-stats`                                                                                                            | identity      | `/admin/stats`                                |
| `/api/groups[/*]`, `/api/me/groups[/*]`, `/api/me/bookings[/*]`, `/api/bookings/*`, `/api/admin/groups[/*]`, `/api/admin/bookings[/*]` | groups        | same path without `/api`                      |
| `/api/admin/group-stats`                                                                                                               | groups        | `/admin/stats`                                |
| `/api/notifications[/*]`                                                                                                               | notifications | same path without `/api`                      |
| `GET /api/admin/overview`                                                                                                              | gateway       | composes identity + groups `/admin/stats`     |
| `/health/live`, `/health/ready`                                                                                                        | gateway       | ready = every upstream `/health/live` answers |

Everything else — including any `/internal/*` path — is a `404` JSON envelope. The table lives in
`src/routes/route-table.ts` and is the whole public surface.

## Security behaviour

- **Fixed upstreams (SSRF guard).** Upstream base URLs come only from `IDENTITY_URL`,
  `GROUPS_URL`, `NOTIFICATIONS_URL`. Targets are `base + rewritten path + original query`; the
  request's `Host` and path segments beyond the defined prefix rewrites never choose the target.
- **Path confusion.** Before routing, paths containing `%2e`, `%2f`, `%5c`, `%00` (also
  double-encoded, any case), a literal backslash or `.`/`..` segments get `400 VALIDATION_FAILED`.
  The query string is not checked.
- **Header allowlist (default deny).** Forwarded: `authorization`, `idempotency-key`,
  `content-type`, `content-length`, `accept`, `accept-language`, `if-none-match`, `user-agent`, plus
  `x-request-id` (the incoming one if it is safe, otherwise a new UUID; echoed on the response).
  Everything else is dropped, including hop-by-hop headers, `cookie`, `x-ft-signature`, `x-user-*`,
  `x-internal-*`, `x-middleware-subrequest` (Next.js CVE-2025-29927) and all client-sent
  `x-forwarded-*` / `forwarded` / `x-real-ip`.
- **Forwarding headers** are rebuilt from Fastify's `trustProxy` view: `x-forwarded-for` from
  `req.ips` (client first); with `TRUST_PROXY` set also `x-forwarded-proto` and `x-forwarded-host`.
- **Admin overview** verifies the JWT in the gateway (JWKS, EdDSA pinned), requires `ADMIN`
  (`analytics:view`), then calls both stats endpoints in parallel with the caller's token. Any
  failure → `503 UPSTREAM_UNAVAILABLE`. Upstreams still verify the token themselves.
- **Failures.** Upstream unreachable or slower than `UPSTREAM_TIMEOUT_MS` → `503 UPSTREAM_UNAVAILABLE`
  (instead of reply-from's own error replies, e.g. 504 on timeout). No retries, so non-idempotent requests are never replayed.
- Helmet headers and a 64 KB body limit come from `createHttpServer`.

## Why `@fastify/reply-from` (not `@fastify/http-proxy`)

`http-proxy` is a convenience layer over `reply-from` that maps one prefix to one upstream. We need
per-path rewrites that are not prefix swaps (`/api/admin/identity-stats` → `/admin/stats`), one
allowlisted route table spanning three upstreams, a header allowlist and a custom 503 envelope.
With `reply-from` the whole decision is one pure, unit-tested function (`resolveRoute`) and one
`reply.from(target, { rewriteRequestHeaders, onError })` call; with `http-proxy` it would be
spread over a dozen plugin registrations plus rewrite hooks.

## Rate limiting

`@fastify/rate-limit`, per client IP (`req.ip`, which honours `TRUST_PROXY`):

- `RATE_LIMIT_MAX` (default 300) per minute for every route except `/health/*`;
- `AUTH_RATE_LIMIT_MAX` (default 10) per minute on `POST /api/auth/login`, `/register`, `/refresh`
  (separate counter per route).

Over the limit → `429` with `{ error: { code: 'RATE_LIMITED' } }` and `retry-after`.
**The store is in-memory**: correct for one replica only. Before running more than one gateway
replica, configure the plugin's Redis store so limits are shared.

## Configuration

| Env                                               | Default         | Notes                                                                     |
| ------------------------------------------------- | --------------- | ------------------------------------------------------------------------- |
| `PORT`                                            | `4000`          |                                                                           |
| `IDENTITY_URL`, `GROUPS_URL`, `NOTIFICATIONS_URL` | — (required)    | absolute http(s) URLs                                                     |
| `JWKS_URL`                                        | — (required)    | identity's `/.well-known/jwks.json`                                       |
| `CORS_ORIGINS`                                    | empty (none)    | comma-separated exact origins; `*` is refused when `NODE_ENV=production`  |
| `RATE_LIMIT_MAX`                                  | `300`           | per minute per IP                                                         |
| `AUTH_RATE_LIMIT_MAX`                             | `10`            | per minute per IP, auth POSTs                                             |
| `TRUST_PROXY`                                     | `false`         | `true`, `false`, or trusted proxy addresses/CIDRs (`10.0.0.0/8,loopback`) |
| `UPSTREAM_TIMEOUT_MS`                             | `10000`         |                                                                           |
| `LOG_LEVEL`, `LOG_PRETTY`                         | `info`, `false` |                                                                           |

`TRUST_PROXY` deviates from "hop count / boolean": Fastify 5.12 deliberately treats a numeric
`trustProxy` as _trust nothing_ (a hop count cannot validate the immediate peer), so a hop count
would silently disable forwarding. The config therefore rejects numbers and accepts the address
list form instead. Use `true` only if nothing but the load balancer can reach the gateway.

## Scripts

```bash
npm run dev -w @ft/gateway-service        # tsx watch
npm run build -w @ft/gateway-service      # tsup → dist/main.js (@ft/* bundled)
npm run start -w @ft/gateway-service
npm run typecheck -w @ft/gateway-service
npx vitest run services/gateway           # unit + integration (fake upstreams on port 0, supertest)
```

## Docker

Build from the repo root: `docker build -f services/gateway/Dockerfile -t flytogether/gateway .`
Multi-stage, `node:20-alpine`, non-root `node` user, `HEALTHCHECK` on `/health/live`. The image
build has not been run on the development machine (no Docker access there).
