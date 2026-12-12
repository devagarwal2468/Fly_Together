# FlyTogether India

**Together We Fly. Together We Save.**

FlyTogether India pools travellers who fly the same Indian route on the same date into a **travel group**. Once
the group is large enough, an operator requests **airline group quotes** and enters them in the admin console;
members review an itemised quote and confirm with their names exactly as on government ID.

> **MVP status — read this first.** No airline integration exists and no money moves. Fares are either
> _estimates_ (with their stated basis) or _admin-entered quotes_; bookings are **simulated commitments**; demo
> data is flagged as demo. Group discounts are **not guaranteed**: our own research found no Indian airline that
> publicly promises cheaper group fares (see [market research](docs/research/01-market-and-competitors.md)).
>
> Current state, test results, open risks and what the owner must provide: **[PROGRESS.md](PROGRESS.md)**.

## What's inside

| Part          | Path                     | Purpose                                                                          |
| ------------- | ------------------------ | -------------------------------------------------------------------------------- |
| Web app (BFF) | `apps/web`               | Next.js 16 UI: landing, search, group detail, create, dashboard, admin console   |
| Gateway       | `services/gateway`       | Single public API entry: routing, rate limits, CORS, request ids                 |
| Identity      | `services/identity`      | Accounts, argon2id passwords, EdDSA tokens + JWKS, consent records, erasure      |
| Groups        | `services/groups`        | Groups, smart matching, join/leave, quotes, bookings, status workflow, analytics |
| Notifications | `services/notifications` | Per-user inbox built from domain events                                          |
| Domain rules  | `packages/domain`        | Pure business rules: fares in paise, status machine, matching, eligibility       |
| Contracts     | `packages/contracts`     | zod schemas for every API body and event                                         |
| Platform      | `packages/platform`      | Config, logging, errors, HTTP server, DB, outbox/events, tokens                  |

Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · decisions: [docs/adr](docs/adr).

## Run it locally (no Docker or Postgres needed)

Requirements: Node.js 20.11+ (24 LTS recommended), npm 10.

```bash
npm install
npm run dev            # gateway :4000, identity :4001, groups :4002, notifications :4003, web :3000
npm run seed           # in a second terminal: demo groups + demo travellers (clearly flagged)
```

Open http://localhost:3000. Each service stores data in an embedded PostgreSQL (PGlite) under its `.data/` folder.

| Demo login       | Email                                           | Password                       |
| ---------------- | ----------------------------------------------- | ------------------------------ |
| Admin (dev only) | `admin@flytogether.local`                       | `ops console dev only 2027`    |
| Demo traveller   | `demo.traveller1@demo.flytogether.local` … `50` | `demo traveller password 2027` |

These credentials exist only in local development defaults; production refuses placeholder secrets.

### Show it to someone on the same WiFi

The dev servers above are for this machine. To let a phone or laptop on the same WiFi open the site, run the
production build of the web app on the network and keep the four services on this machine only (`scripts/dev.mjs`
binds them to `127.0.0.1`). Use a separate data folder and your own admin password, because the dev admin password
above is public:

```bash
ADMIN_EMAIL=admin@flytogether.local ADMIN_PASSWORD='<your own long password>' \
  PGLITE_DIR=.data-share npm run dev -- --api          # terminal 1: services on 127.0.0.1 only
ADMIN_PASSWORD='<same password>' npm run seed           # terminal 2: demo data
npm run build -w @ft/web && cd apps/web && NODE_ENV=production GATEWAY_URL=http://127.0.0.1:4000 \
  SESSION_COOKIE_SECURE=false npx next start -H 0.0.0.0 -p 3000   # terminal 2: web on the WiFi
```

Then open `http://<this computer's WiFi IP>:3000` (find it with `ip -4 -br addr`). This is plain http, for a demo
only: anyone on that WiFi can reach the site, so stop it when the demo is over. A public link needs HTTPS and the
deployment steps in [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md).

### Backend only, or with Docker

```bash
npm run dev -- --api                     # services without the web app
cp .env.example .env && docker compose up --build   # Postgres + all services + web
```

## Quality gates

```bash
npm run typecheck && npm run lint && npm run format:check
npm test                 # unit + integration (incl. a 4-process system test)
npm run test:e2e         # Playwright journeys (needs a Playwright browser)
npm run test:perf        # k6 load test (stack running, k6 installed)
```

See [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md) for what each level proves and measured results.

## Documentation

| Document                                          | What it covers                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md)           | Services, boundaries, events, security model, scaling path           |
| [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Every public endpoint, errors, idempotency, internal events          |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)     | Tables per service, constraints, personal data and erasure           |
| [TESTING_GUIDE.md](docs/TESTING_GUIDE.md)         | Test levels, commands, measured performance                          |
| [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)   | Images, secrets, CI/CD, migrations, backups                          |
| [CONTRIBUTING.md](CONTRIBUTING.md)                | Branching, TDD workflow, rules                                       |
| [CHANGELOG.md](CHANGELOG.md)                      | Release notes                                                        |
| [docs/research](docs/research)                    | Market & regulation, design system, architecture & security research |
| [docs/security](docs/security)                    | Security review and its fixes                                        |

## Honesty rules this codebase enforces

- Every fare is labelled _estimate_ (with basis and date) or _airline quote_ (with validity); totals are itemised.
- No fake urgency: progress counts and countdowns come from real data only.
- Demo data is flagged `isDemo`; demo testimonials are labelled as demo.
- No airline partnership is implied anywhere.
- Co-travellers see first name + initial only with consent; contact numbers are admin-only.

## Licence and use

Built as a student/faculty incubator project at Graphic Era. Not licensed for commercial use.

The photos in `apps/web/public/images` are not ours: they come from Wikimedia Commons under CC BY or CC BY-SA licences.
Each one is listed with its author, licence and source in `apps/web/src/content/image-credits.json` and on the site's
`/credits` page. Keep that credit if you reuse them.
