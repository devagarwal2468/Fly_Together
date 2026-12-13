# FlyTogether India: progress checklist

Last updated: 2026-12-12. Branch `develop`, merged to `main` for the first public push. Remote:
`git@github.com:devagarwal2468/Fly_Together.git` (public).

Read this first, then `README.md` → `docs/ARCHITECTURE.md` → `docs/TESTING_GUIDE.md` → `docs/security/`.

"Verified" below means the command was run on the development machine on 2026-12-12 and the result was read.

## 1. Features (product brief)

| Feature                                                                                  | Status               | Where                                                |
| ---------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------- |
| Landing page (tagline, headline, how it works, savings example, demo labels)             | Done                 | `apps/web/src/app/page.tsx`, `/how-it-works`         |
| Photo design: hero, destination photo cards, festival tiles, group banner, `/credits`    | Done                 | `apps/web/public/images`, `image-credits.json`       |
| Group discovery and search (route, date, optional return, tolerance ±0–3, default exact) | Done                 | `/search`, groups `GET /groups/search`               |
| Create group (duplicate route+date refused: `MATCHING_GROUP_EXISTS`)                     | Done                 | `/groups/new`                                        |
| Join / leave (no duplicate membership, seat caps, 24 h rejoin cooldown)                  | Done                 | `/groups/[id]`                                       |
| Mobile number verification by one-time code, required to create or join (F6)             | Done (no real SMS)   | `/verify-phone`, identity `/me/phone/verification`   |
| Six-stage workflow + cancelled, automatic MIN_REACHED                                    | Done                 | `@ft/domain` status machine, admin status actions    |
| Airline quotes entered by admin (itemised), member confirms with names as on ID          | Done                 | `/admin/groups/[id]`, quote response dialog          |
| User dashboard (my groups, next step, notifications)                                     | Done                 | `/dashboard`                                         |
| Admin dashboard (analytics with Recharts, groups, users, bookings, CSV)                  | Done                 | `/admin/*`                                           |
| Notifications (in-app inbox; email/SMS adapters log only)                                | Done (in-app only)   | notifications service                                |
| Fare model in paise: ₹18,000 → ₹12,000 + ₹199 = ₹12,199, saving ₹5,801                   | Done, unit-tested    | `@ft/domain` fees                                    |
| Honesty: no live fares, no airline partnership claims, demo data labelled                | Done                 | seed uses "Illustrative demo figure"; demo banner    |
| Payments                                                                                 | Simulated only       | `PaymentProvider` port; no card data stored anywhere |
| Privacy: consents (append-only), DPDP erasure across services, grievance and legal pages | Done (needs counsel) | identity, `/legal/*`, `/grievance`                   |
| Cancellation / refund policy                                                             | Draft only           | `/legal/refunds` (marked "Draft for legal review")   |

## 2. Tests (verified 2026-12-12 on `develop`)

| Level                                                           | Result                                                                                                                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit + integration (Vitest, PGlite)                             | 118 files, 1,076 tests passed (+2 tests that run only on real PostgreSQL in CI)                                                                                                                                 |
| Cross-service system test (4 real processes)                    | 10/10                                                                                                                                                                                                           |
| E2E (Playwright)                                                | 20/20: 5 journeys × Firefox, Chrome, mobile Chrome (Pixel 7), WebKit; 0 hydration errors                                                                                                                        |
| Load (k6, dev machine under heavy other load)                   | 287 req/s, p95 217 ms, 0 errors in 23,014 requests (916 req/s, p95 52 ms earlier with less load; read path unchanged)                                                                                           |
| Concurrency (k6, phones verified via dev SMS outbox)            | 60 users on a 40-seat group: 40/40 seats, never oversold, 61/61 checks                                                                                                                                          |
| Old-browser simulation                                          | Popover API deleted in Firefox: polyfill loads, account menu opens/closes                                                                                                                                       |
| Static gates                                                    | `typecheck`, `lint`, `format:check` all exit 0                                                                                                                                                                  |
| Mobile audit vs MakeMyTrip, ixigo, Cleartrip, Google Flights    | `docs/research/04-measured-benchmark.md`: our JS 172–184 KB vs 0.9–2.2 MB; CLS 0; axe WCAG A/AA 0 violations (theirs 2–11 rules)                                                                                |
| Visual design vs the same sites (first screen, desktop + phone) | `docs/research/05-visual-design-comparison.md`: 0 text below WCAG contrast (theirs 14–20; Google 0); body 16 px; no install/login walls; weak spots: search not first on phones, 12 px min text vs Google 14 px |
| Paired speed run (phone, Slow 4G, 4× CPU, quieter machine)      | TBT 68–106 ms (theirs 0.7–2.5 s), LCP 0.86–1.14 s from localhost (favours us); `docs/research/04-measured-benchmark.md`                                                                                         |

Real PostgreSQL: the CI job "Integration tests on real PostgreSQL" (whole integration suite, lock races included)
passed on GitHub on 2026-12-12 (run 48983969198); locally there is no Docker, so `npm run verify:postgres` still
needs Docker access. Not covered yet: real iOS 16 Safari and real Android phones, Docker images, field timings from
a deployed host.

## 3. Bugs found and fixed today (all with a regression test)

- Web BFF did not forward the visitor's IP → the whole site shared one rate-limit bucket and one login-throttle key.
- Account erasure released seats already ticketed with the airline (resale risk) and could keep naming the erased user
  as an event recipient.
- Quote expiry ran an `UPDATE` on every public read → write-free reads + hourly job (380 → 916 req/s).
- Security review: 14 of 15 findings fixed, 1 partly (F6 seat squatting); F8d, F9 per-producer keys and F15 were done
  on branch `fix/events-hardening`, F9 Ed25519 event signatures on `fix/event-signatures-ed25519` (see the status
  table in `docs/security/SECURITY_REVIEW_2026-12-12.md`).
- Web typecheck failed in a fresh clone (missing route types) → `next typegen` before `tsc`.
- Playwright left 5 servers running after tests → graceful SIGTERM shutdown.
- CI `format:check` would have failed on 112 files → formatted.

## 4. Deployment readiness

| Item                                                 | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dockerfiles (node:24-alpine, non-root, healthchecks) | Written, **never built** (user is not in the `docker` group)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `docker-compose.yml` (Postgres, per-service roles)   | Written, **never run**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| GitHub Actions (CI, CodeQL, dev/staging/prod deploy) | CI (11 jobs: quality on Node 20/24/26, real PostgreSQL, E2E, audit, 5 Docker image builds) and CodeQL **pass** on `main` `b709d53` (2026-12-12). Deploys are opt-in (`DEPLOY_ENABLED`) and skip until a host exists. The real-PostgreSQL job's occasional failures were Node itself aborting (`V8 ... Check failed: jit_page.has_value()`, Node 24.22.3 on GitHub's runner) while the system test booted a service; found through the new annotations, the system test now restarts a service only for that signature                                                                                                   |
| Free public demo (Vercel + Render + Neon)            | 2026-12-13: `render.yaml`, `deploy/render` (all-in-one image + launcher), `apps/web/vercel.json`, guide §9. Launcher run locally (4 processes, PGlite): seed 7 groups + 50 travellers, login via gateway with `EDGE_PROXY_SECRET`, events delivered. Memory measured locally without PGlite share: gateway 78 MB, launcher 60 MB, DB services ~90–140 MB each; CI job "All-in-one image" booted it on real PostgreSQL with `--memory 512m`: seeded, featured groups served, **198 MiB / 512 MiB** after the seed (run 49109428864, `cd0a30b`). **Not yet deployed**: needs the owner's Vercel, Render and Neon accounts |
| Secrets                                              | None committed; `.env.example` has placeholders that production refuses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Production checklist                                 | `docs/DEPLOYMENT_GUIDE.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### What the owner needs to provide

1. Done 2026-12-12: pushed to `github.com/devagarwal2468/Fly_Together` (public). Dependabot: the first 10 PRs were
   closed by Dependabot itself after the new `.github/dependabot.yml` (action bumps applied in `0589b7e`, SHAs
   checked against release tags; Node 25 = end-of-life, never merged). #11 (tailwindcss 4.3.5, Playwright 1.65)
   merged. Open majors, each checked locally on 2026-12-12 and **blocked**, not forgotten:
   - #13 ESLint 10, #15 @eslint/js 10: `eslint-config-next` 16.5.1 pulls `eslint-plugin-import` 2.32.0, whose peer
     range stops at ESLint 9.
   - #18 TypeScript 7: `@typescript-eslint/parser` 8.75 and `eslint-config-next` 16.5.1 accept TypeScript < 6.1.
   - #16 jest-dom 8 (needs Vitest 5), #17 jsdom 31, #19 tsup 9, #12 Vitest 5, #14 coverage-v8 5: need Node ≥ 22.
     Node 20 is end-of-life (April 2026) but CI and this PC still run it. **Owner decision:** drop Node 20 (engines
     `>=22`, CI matrix 22/24/26, install Node 24 on the dev PC) — then these can be taken one by one.
2. Docker access to build and run the stack locally: `sudo usermod -aG docker $USER`, then log out and in. Then
   run `npm run verify:postgres` (integration suite on real PostgreSQL) and `docker compose up --build`.
3. For any public deployment: a host, a managed Postgres in an Indian region, real secrets in a secret manager, and
   legal review of the privacy, refund and grievance pages.
4. Before taking real users or money: move off the university Claude account (education and research use only).

## 5. Technical debt and open risks

- **Seat squatting (F6):** caps exist and a verified mobile number (one per active account) is required to create or
  join; a refundable deposit is still open (needs a real payment gateway, not simulated).
- **No SMS provider:** the `SmsSender` port has only a log-only adapter; production answers 503 to every code request.
  A provider registered on a DLT platform (TRAI rules), with a sender ID and an approved OTP template, is needed before
  launch. Per-IP daily caps (30) can hit users behind carrier CGNAT; tune with real traffic.
- **Event signatures (F9, fixed):** Ed25519; consumers hold only public keys, so a compromised consumer cannot forge
  another producer's events. Still true by design: a compromised producer can sign its own event types, and the
  destination is not signed (harmless while every subscriber gets the same events; revisit if that changes).
  Operators must now generate two event key pairs and `IDENTITY_HASH_SECRET` (`docs/DEPLOYMENT_GUIDE.md`).
- **Consent withdrawal (F8d)** reaches groups asynchronously (normally < 1 s, longer while groups is down); a
  confirmation in that window is cancelled when the event arrives. Withdrawals made before this change were never sent
  (no backfill; nothing is deployed yet). Whether the member's contact phone counts as airline data is open (kept today).
- **Retention numbers** (35-day dedupe, 30-day dead letters) were reasoned from the relay rules, not tuned on real
  traffic; the purge indexes were created without `CONCURRENTLY` (fine while tables are small).
- **Registration reveals whether an email exists** (`EMAIL_TAKEN`), a deliberate UX trade-off for now.
- **Rate limits:** per process by default; set `REDIS_URL` when running several gateway replicas so they share one
  budget (tested on real Redis in CI). If Redis is down, requests pass unthrottled rather than failing (logged).
  Identity's sign-in throttle was already shared: it lives in the `login_throttle` table.
- **Refresh-token dedupe in the web app** is per process (several web replicas need sticky sessions or a shared lock).
- **Web behind no proxy** (`WEB_TRUSTED_PROXY_HOPS=0`) trusts the client's `X-Forwarded-For`; production must run the
  web app behind a proxy and set it to 1 or more.
- **Boot-time migrations** now hold a PostgreSQL advisory lock, so replicas starting together apply each migration
  once (tested on real PostgreSQL in CI). A separate migrate step before rollout is still the cleaner deploy shape.
- **Cancellation/refund terms** are placeholders; airline quotes are entered manually (no GDS/NDC integration).
