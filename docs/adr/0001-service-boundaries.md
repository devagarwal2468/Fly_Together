# ADR 0001 — Service boundaries: four services by business capability

Date: 2026-12-12 · Status: accepted

## Context

The engineering brief asks for a microservices architecture and lists nine candidate services, while also saying
"do not create artificial microservices". Our own research (docs/research/03-architecture-and-security.md) found
that companies that scaled well mostly started from a modular monolith and split later, and recommended that.

## Decision

Four deployable services plus the web BFF: **gateway, identity, groups, notifications**. Each owns its database and
has its own Dockerfile, config, migrations and test suite.

- Matching, quotes, booking requests and analytics stay **inside `groups`**: they change one aggregate (a group's
  seats, status and members) and need single-transaction consistency. Matching rules are pure functions in
  `@ft/domain`, so a separate matching service can be extracted later without rewriting them.
- Payment is a **port** (`PaymentProvider`) with a simulated implementation, not a service, until real money moves.
- Admin/analytics is split by data ownership; the gateway composes the overview.

## Consequences

- Independent deploys where boundaries are real; fewer distributed transactions.
- Shared code is limited to `@ft/domain`, `@ft/contracts`, `@ft/platform` (no shared database).
  − More moving parts than a monolith for a small team; mitigated by one `npm run dev` that starts everything.
