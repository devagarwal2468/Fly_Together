# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added

- Free public demo deployment: web app on Vercel, API on one Render free web service, database on Neon
  (`render.yaml`, `apps/web/vercel.json`, guide §9). `deploy/render/launch.mjs` runs identity, groups and
  notifications on 127.0.0.1 and only the gateway on `$PORT`, so identity stays reachable only through the gateway
  even though Render's free services cannot use the private network. Every key is derived from one Render-generated
  `FT_MASTER_SECRET` (HKDF-SHA256, one label each); each child process gets only its own settings. The launcher
  creates the three databases on first boot. CI builds this image and boots it against PostgreSQL in 512 MB.
- `EDGE_PROXY_SECRET` (gateway and web): a web app with no fixed address (Vercel) vouches for each visitor's address
  with a shared secret, so rate limits and identity's login throttle stay per visitor. Without the secret the
  headers are ignored and never forwarded.
- `PUBLIC_DEMO=true` (identity, production only): no SMS provider, so the phone verification code is returned to the
  signed-in person and shown on screen; the demo seed uses it. Off by default.

- Optional shared rate limits: with `REDIS_URL` set, every gateway replica counts against one budget per person / IP
  (`@fastify/rate-limit` Redis store). Unset keeps per-process counters. If Redis is unreachable, requests pass
  (logged) instead of the site failing. CI runs a two-replica test against a Redis service container.
- Photo-led design: full-bleed hero photo with the search card over its edge; group cards with the destination's
  landmark photo (row layout on search results); festival tiles (Diwali, Chhath Puja, Durga Puja); a photo banner
  on the group page; thumbnails on the dashboard; a photo closing band. 37 photos from Wikimedia Commons (CC BY /
  CC BY-SA), each credited on the new `/credits` page and in a caption where the photo is large. Cities without a
  licensed photo (Raipur, Surat, Mangaluru, Visakhapatnam) get a branded fallback.
- `npm run images:manifest` builds `images.generated.ts` (size, blur placeholder, credit) from
  `image-credits.json`; a unit test fails if any photo has a licence other than CC0, public domain, CC BY or CC BY-SA,
  lacks an author or source, or is missing on disk.
- Optional return date in the search form.
- Monorepo with four services (gateway, identity, groups, notifications), Next.js BFF web app and three shared
  packages (domain rules, zod contracts, platform infrastructure).
- Group matching by route, travel date and return date with configurable tolerance; duplicate groups for the same
  route and date are prevented (`MATCHING_GROUP_EXISTS`).
- Six-stage group workflow (Gathering → Minimum reached → Requesting quotes → Quote received → Passenger
  confirmation → Booking confirmed) plus cancellation; automatic minimum-reached transition.
- Itemised airline quotes (base fare, taxes, deposit, name deadline, cancellation terms) entered by admins;
  quote responses with names exactly as on government ID.
- Fare breakdown in integer paise with platform fee and optional tax on the fee; honest comparison basis.
- Simulated booking commitments behind a `PaymentProvider` port.
- Transactional outbox with signed HTTP delivery, retries, dead letters and lease-based claiming.
- Per-producer event keys, verified against the event's claimed source (security review F9).
- Hourly purge of `processed_events` (35 days) and dead-lettered outbox rows (30 days, logged first) (F15).
- Consent withdrawal has an effect: `user.consent_withdrawn` / `user.consent_granted` (versioned), groups refuses
  confirmations with `422 CONSENT_REQUIRED` and cancels unbooked ones; `POST /api/me/consents/{purpose}/grant` and a
  "Give consent again" button on the profile (F8d).
- EdDSA access tokens with JWKS, rotating refresh tokens with reuse detection, argon2id passwords (NIST
  SP 800-63B-4 length policy and blocklist), login lockout.
- DPDP-minded consent records (append-only), account erasure propagated to groups and notifications.
- Admin analytics: active groups, passengers grouped, popular routes, conversion funnel, weekly creations.
- Phone verification by one-time SMS code before creating or joining a group (F6): `POST /api/me/phone/verification`
  (`/resend`, `/confirm`), `pv` token claim, `403 PHONE_VERIFICATION_REQUIRED`; codes expire in 10 minutes, 5 tries,
  60 s resend cooldown, daily caps per number, account and IP. The production SMS adapter is a placeholder that
  answers `503 SMS_UNAVAILABLE` until a DLT-registered provider is configured.
- Cross-browser E2E: Firefox, system Chrome, mobile Chrome (Pixel 7) and WebKit.
- Measured visual design comparison (fonts, colours, CTA contrast, text contrast, tap targets) on desktop and
  phone (`docs/research/05-visual-design-comparison.md`, `scripts/design-compare.mjs`).
- Measured mobile benchmark against MakeMyTrip, ixigo, Cleartrip and Google Flights
  (`docs/research/04-measured-benchmark.md`, `scripts/audit-mobile.mjs`).
- Demo seed script, k6 load and concurrency tests, cross-service system test, GitHub Actions CI/CD, Docker
  Compose stack, documentation set.

### Changed

- CI: GitHub Actions moved to versions that run on Node 24 (checkout v7.0.1, setup-node v7.2.0, upload-artifact
  v7.0.2, CodeQL v4.39.6, Docker buildx v4.4.1 / build-push v7.4.0 / login v4.8.0). The old majors target Node 20,
  which GitHub has deprecated on its runners (CI warned on every job). Every pin is a full commit SHA, checked against the action's release tag.
- CI quality matrix now also runs on Node 26 (current LTS) besides 20 and 24.
- Dependabot: action updates arrive as one grouped PR; Node image majors and `@types/node` majors are not proposed
  automatically (Node 25 was proposed and is end-of-life); dev-tool majors arrive one per PR instead of inside the
  grouped minor/patch PR.
- Search shows return-trip groups to one-way travellers (and one-way groups to return travellers), after the trip
  type asked for. A return date that was asked for must still match. The duplicate-group check at creation stays
  strict (`includeOtherTripTypes` is off there).
- The search card uses two rows from the `lg` breakpoint (route on top), so city names are no longer cut off.
- "How it works" steps have icons and a connecting line.
- Search results on wide screens: one column of group cards next to a sticky "Not your date?" panel (start a
  group for the route, plus the home page's three promises from a shared `TrustPoints` component) instead of a
  2-column grid that left half the page empty with one result.
- Web UI uses native `<dialog>`, Popover API and a small toast stack instead of Radix: 32–40 KB less gzipped JS per
  public page. A popover polyfill loads only on browsers without the API (e.g. Safari < 17 on older iPhones).
- Quote reads never write: expired quotes are filtered by `valid_until` and an hourly job records `EXPIRED`
  (public search throughput 380 → 916 req/s in the same test conditions).
- Seat caps per member (6, at most 25% of a group) and at most 3 open groups per user; 24 h rejoin cooldown.
- **Breaking (configuration):** events are signed with Ed25519 instead of HMAC-SHA256 (F9). Producers take
  `EVENT_SIGNING_KEY` (their own PKCS8 private key) instead of `EVENT_SIGNING_SECRET`; consumers take public keys
  only, `EVENT_VERIFY_KEYS=identity:<SPKI>,groups:<SPKI>`. The header is `x-ft-signature: t=<ms>,v2=<base64url>`;
  `v1` HMAC headers are refused. Compose/.env names: `IDENTITY_EVENT_PRIVATE_KEY`, `IDENTITY_EVENT_PUBLIC_KEY`,
  `GROUPS_EVENT_PRIVATE_KEY`, `GROUPS_EVENT_PUBLIC_KEY`. The development fallback to one shared secret is removed;
  `npm run dev` generates fresh key pairs at every start.
- **Breaking (configuration):** identity's consent IP-hash and login-throttle keys derive from the new
  `IDENTITY_HASH_SECRET` instead of the event key. `ip_hash` values written before this change no longer match new
  ones (nothing is deployed, so no migration).

### Fixed

- The real-PostgreSQL CI job failed now and then with no test named. With the new annotations the cause showed:
  Node itself aborted (`V8 Fatal ... Check failed: jit_page.has_value()`, Node 24.22.3 on GitHub's runner) while the
  system test's identity process booted. The system test now restarts a service (at most twice) only for that V8
  abort signature; crashes from our code still fail it. Checked locally by faking the abort on first boot.
- Service replicas starting at the same time ran database migrations concurrently (no lock). Migrations now run under
  a PostgreSQL session advisory lock on a single connection; a real-PostgreSQL test starts four replicas at once and
  checks every migration is recorded exactly once.
- A PostgreSQL connection lost while idle in the pool (database restart or failover, network drop, an administrator
  ending sessions) raised an `'error'` event with no listener, which ends a Node process: any service could exit on
  a database blip. The pool now logs it and reconnects on the next query (`survivePoolErrors`); a test on the real
  PostgreSQL CI job kills a pooled connection with `pg_terminate_backend` and checks the next query works.
- CI annotations now include every failed test, failed file and unhandled error. Vitest's own GitHub reporter skips
  errors with no stack frame in our code, so a flaky failure in the real-PostgreSQL job showed only "exit code 1".
- Deploy workflows failed on every successful CI run since the first push: the image path used the repository name
  as is (`Fly_Together`) and registry paths must be lowercase. Paths are now lower-cased. Deploys are now opt-in
  (repository variable `DEPLOY_ENABLED=true`) because no hosting target exists yet, and CI builds all five Docker
  images without pushing, so a broken Dockerfile fails CI rather than a deploy.
- "Invite family" did nothing on plain http (e.g. the same-WiFi demo): the Web Share and Clipboard APIs exist only
  in secure contexts and the error was swallowed. It now falls back from share sheet to clipboard to a read-only,
  pre-selected link field; closing the share sheet still does nothing more.
- CI end-to-end job installed only Chromium, but Firefox is always a Playwright project, so the first CI run failed
  its E2E step. CI now installs Chromium, Firefox and WebKit and runs the same four browser projects as local runs.
- Round-trip groups could never be found: the search form had no return date and matching required the same
  trip type.
- `outbox.test.ts` "retries with backoff" failed every day after 10:00 UTC on 2026-12-12: it enqueued on the real
  clock but ran the relay on a fixed clock. It now enqueues on the relay's clock.
- E2E runs failed now and then with `MATCHING_GROUP_EXISTS`: all browser projects share one database, and random
  dates on the same route collided. `createGroup` now retries with a fresh date and reports the date it used.
- Joining a group crashed on a plain-http address (for example a WiFi demo or an older phone browser): the join form
  used `crypto.randomUUID`, which browsers offer only on HTTPS or localhost. It now falls back to
  `crypto.getRandomValues` (`apps/web/src/lib/uuid.ts`).
- Sign-in hung on a plain-http production build: the CSP sent `upgrade-insecure-requests`, so the browser sent the
  sign-in request to https. The directive now follows the same HTTPS switch as Secure cookies
  (`SESSION_COOKIE_SECURE`).
- Gateway rate limits key signed-in requests by user instead of IP, so people sharing one public IP (mobile
  carrier-grade NAT, college networks) no longer exhaust each other's budget; found when four E2E browsers on one
  IP hit 429 on `/api/me`. Invalid tokens still count against the IP.
- Default "service unavailable" text no longer blames the group service when the session check failed.
- The web BFF forwards the visitor's IP, so gateway rate limits and the identity login throttle are per visitor
  instead of shared by the whole site.
- Account erasure keeps seats already ticketed with the airline and never makes an erased user an event recipient.
- Members can no longer change or leave a BOOKED request (`BOOKING_LOCKED`).
- Hydration error on the mobile bottom navigation after a fast client navigation (server snapshot of the path).
- Layout shift on search (CLS 0.305 → 0) by loading Inter with `display: optional`; logo accessible name now
  contains its visible text (axe `label-in-name`).
- k6 join-race verifies phones in setup, so it still measures seat races after F6.

### Security

- `npm run dev` now binds the four services to `127.0.0.1`. Before, they listened on every network interface, so
  anyone on the same WiFi could reach them directly.
- Fixes from the 2026-12-12 internal security review: see the fix-status table in
  `docs/security/SECURITY_REVIEW_2026-12-12.md` (14 fixed; F6 partly fixed with the remaining work listed).
- F9 closed: a consumer holds only producers' public keys, so a compromised notifications service can no longer forge
  identity events such as `user.erased` into groups.
