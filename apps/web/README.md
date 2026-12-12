# @ft/web — FlyTogether India web app

The user-facing site and admin console for **FlyTogether India**, a group flight booking MVP:
travellers on the same route and date pool into a group, an operator requests airline group
quotes, and members confirm with names exactly as on their government ID.

> MVP demo: no real bookings or payments. A banner saying so is shown on every page, for every role.

Next.js 16.5 (App Router, `cacheComponents` + Partial Prefetching), React 19, Tailwind CSS v4,
native `<dialog>`, popover and `<details>` primitives (no Radix), Recharts (admin only). Design
spec: `docs/research/02-design-system.md`.
Security notes: `docs/research/03-architecture-and-security.md`.

## Architecture

The web app is a **backend-for-frontend (BFF)**. The browser talks only to Next.js; Server
Components and Server Actions call the gateway server-side. The browser never sees the gateway URL
or any token.

```
Browser ──► Next.js (this app) ──server-side fetch──► gateway (GATEWAY_URL) ──► services
             proxy.ts: CSP nonce, security headers, token refresh (no authorization)
             pages/layouts/actions: session + role checks
```

```
src/
  app/                  routes (pages, layouts, loading/error states, /api/health)
  components/ui/        design-system primitives (Button, Badge, Money, StatusPill, Dialog, Stepper, …)
  components/<feature>/ landing, search, groups, dashboard, admin, layout, content, feedback
  lib/                  pure helpers (formatting, countdown, cities, fares, status) — unit tested
  lib/actions/          Server Actions ('use server'), used with useActionState
  lib/server/           server-only code
    api/                the ONLY gateway client: typed calls + zod response schemas
    session.ts          getSession() / requireUser() / requireAdmin()
    session-config.ts   cookie names and options (shared with proxy.ts)
    refresh.ts          refresh-token rotation with in-flight dedupe
  proxy.ts              Next 16 "proxy" (formerly middleware)
```

- **Single typed API module.** Every gateway call goes through `lib/server/api/client.ts`
  (`api()`), which returns `{ ok, data } | { ok: false, error }` and validates every response with
  zod. Schemas reuse `@ft/contracts` where a DTO exists; fields the backend branches are still
  adding are declared leniently in `lib/server/api/schemas.ts`, so contract drift is fixed in one place.
- **Domain logic is imported, not copied:** `formatINR`, `calculateFareBreakdown`,
  `STATUS_ORDER`/`STATUS_LABELS`/`stageIndex`, `CITIES`/`resolveCity`, `isOpenForJoining`,
  `allowedTransitions` come from `@ft/domain`.
- **Sessions.** Access and refresh tokens live in `httpOnly`, `SameSite=Lax` cookies,
  `Secure` in production: `__Host-ft_at` and `__Secure-ft_rt` (plain `ft_at`/`ft_rt` in development).
  `proxy.ts` rotates the pair shortly before the access token expires and forwards the new token to
  the same render. Server Actions retry once after refreshing on a 401. `getSession()` verifies the
  session by calling `/api/me`, cached per request with React `cache()`.
- **Authorization is never done in `proxy.ts`** (CVE-2025-29927). Dashboard and admin layouts/pages
  call `requireUser()`/`requireAdmin()`, every Server Action re-checks the session, and the gateway and
  services enforce roles again.
- **Mutations** go through Server Actions (Next.js checks `Origin` against `Host`). Join requests
  send a fresh `Idempotency-Key` per submit. The only Route Handler is `GET /api/health`; any future
  unsafe Route Handler needs its own `Origin`/`Sec-Fetch-Site` check.
- **Headers.** `proxy.ts` sets a per-request nonce CSP (`script-src 'self' 'nonce-…' 'sha256-…'`,
  `frame-ancestors 'none'`, `object-src 'none'`, …). No `'strict-dynamic'`: with Cache Components
  the prerendered static shell carries same-origin `<script src>` tags without a nonce. Inline
  scripts need the nonce, except React's one fixed shell snippet, allowed by hash. Do not render
  Suspense boundaries that complete during prerender (they emit an un-nonced inline script);
  request-dependent UI such as the active nav link renders after `connection()`. `next.config.ts` adds `Referrer-Policy`,
  `Permissions-Policy`, `X-Frame-Options`, `X-Content-Type-Options` and HSTS in production.

## Configuration

| Variable                | Default                           | Purpose                                                                   |
| ----------------------- | --------------------------------- | ------------------------------------------------------------------------- |
| `GATEWAY_URL`           | `http://127.0.0.1:4000`           | Gateway base URL, used server-side only                                   |
| `SESSION_COOKIE_SECURE` | `true` when `NODE_ENV=production` | Force `Secure`/prefixed cookies on or off (e.g. an http-only staging box) |
| `PORT`                  | `3000`                            | Port for `npm run dev` / `npm run start`                                  |

Nothing is exposed through `NEXT_PUBLIC_*`.

## Commands

Run from the repository root.

```bash
npm install                          # once
npm run dev                          # whole stack: services + web on :3000
PORT=3100 npm run dev -w @ft/web     # web only, on another port (pages show "unavailable" states without the gateway)
npm run build -w @ft/web             # production build (standalone output)
npm run typecheck -w @ft/web
npm run lint -w @ft/web
npx vitest run                       # unit tests (web tests live in apps/web/test/unit)
npm run test:e2e                     # Playwright E2E (starts the full stack via `npm run dev`)
npx playwright test --list           # list E2E tests without running them
```

E2E specs are in `tests/e2e/`. Locally they run on Firefox; Chromium is added automatically when its
browser is installed (CI). Admin credentials default to the dev values in `scripts/dev.mjs`
(`ADMIN_EMAIL`, `ADMIN_PASSWORD` override them).

### Docker

```bash
docker build -f apps/web/Dockerfile -t flytogether-web .
docker run -p 3000:3000 -e GATEWAY_URL=http://gateway:4000 flytogether-web
```

Multi-stage build on `node:24-alpine`, Next.js standalone output traced from the repo root
(`apps/web/server.js` inside the image), non-root user, `HEALTHCHECK` on `/api/health`. The build
needs network access for Google Fonts. `apps/web/Dockerfile.dockerignore` is the ignore file
(BuildKit).

## Design-system rules worth knowing

- **Every amount renders through `<Money>`** (Plus Jakarta Sans, tabular numerals, `₹` with lakh
  grouping via `formatINR`). Never type a bare `₹` in Inter-styled text.
- **Estimate vs quote.** `kind="estimate"` always shows an _Estimate_ badge whose popover states the
  basis and date; airline quotes show an _Airline quote_ badge with the validity time in IST.
  Totals are all-inclusive (the ₹199 per-seat service fee is included from the first card).
- **One orange (accent) CTA per view.** The primary button is navy. Orange text only from orange-600.
- **No fake urgency or social proof.** Countdowns show real deadlines from the API and never reset;
  demo groups and testimonials are labelled.
- Dates use `Intl` `en-IN` in `Asia/Kolkata` ("Tue, 27 Oct", "Fri, 16 Oct, 23:59 IST").
- Mobile first at 360 px with a bottom nav; 44 px touch targets; `prefers-reduced-motion` respected.

## Known gaps

- Pages that need data render a graceful "service unavailable" state when the gateway is down.
- The nonce CSP uses `style-src 'self' 'unsafe-inline'` because inline `style` attributes (progress
  bars, chart internals) cannot carry a nonce. Popover positioning sets styles through the CSSOM,
  which CSP does not restrict.
- Refresh-token dedupe is per process. With several web replicas, two concurrent refreshes with the
  same token could trigger the identity service's reuse detection; a shared lock is needed before
  scaling out.
- The client IP is not forwarded to the gateway, so gateway rate limits see the web server's IP.
  Forwarding needs an agreed trusted-proxy header between web and gateway.
- The Docker image has not been built on the development machine (no Docker available there).
