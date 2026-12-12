# Contributing to FlyTogether India

## Workflow

1. Branch from `develop`: `feature/<area>`, `fix/<issue>`, `docs/<topic>`. `main` only receives tested
   merges from `develop` (release) and is always deployable.
2. **Test first.** Write the failing test, run it and check it fails for the expected reason, implement the
   minimum, rerun, refactor, rerun everything relevant.
3. Before pushing, run the same gate CI runs:
   ```bash
   npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
   ```
4. Commit in small logical units using Conventional Commits (`feat(groups): ...`, `fix(identity): ...`,
   `test(...)`, `docs(...)`, `chore(...)`, `ci(...)`). Explain *why* in the body when it is not obvious.
5. Open a pull request into `develop` using the template; CI must be green before merge.

## Rules that keep the codebase healthy

- **Never commit secrets** (`.env`, keys, tokens). `.env.example` documents every variable.
- **Never disable a failing test** to get green; find the root cause.
- Business rules live in `@ft/domain` (pure, no I/O). Services call them; they do not re-implement them.
- Every request/response/event shape lives in `@ft/contracts` (zod). Change the contract first, then both sides.
- Services never read another service's database. Cross-service data travels in events or API calls.
- Money is integer paise. Dates are `YYYY-MM-DD` for travel days, ISO timestamps in UTC otherwise.
- Database changes: edit `src/db/schema.ts`, run `npm run db:generate -w @ft/<service>`, commit the SQL.
  Migrations must be backwards compatible (expand → migrate data → contract in a later release).
- Product honesty: fares are labelled *estimate* or *airline quote*; demo data is flagged; no airline
  partnership is implied; no fake urgency (counters/timers must come from real data).
- Personal data: log ids, never names/phones/emails/tokens; co-travellers see first name + initial only with consent.

## Where things are

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the service map and [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md)
for how to run each test level. Architecture decisions are recorded in [docs/adr](docs/adr).
