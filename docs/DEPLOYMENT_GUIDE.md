# Deployment guide

Status: the code is container-ready and CI/CD workflows exist, but **nothing has been deployed** and the Docker
images have not yet been built on the development machine (no Docker daemon access). Treat this as the runbook
for the first deployment.

## 1. What gets deployed

| Image         | Dockerfile                          | Port | Health                          | Needs                                     |
| ------------- | ----------------------------------- | ---- | ------------------------------- | ----------------------------------------- |
| gateway       | `services/gateway/Dockerfile`       | 4000 | `/health/live`, `/health/ready` | URLs of the 3 services, JWKS URL          |
| identity      | `services/identity/Dockerfile`      | 4001 | same                            | Postgres DB `identity`, `JWT_PRIVATE_KEY` |
| groups        | `services/groups/Dockerfile`        | 4002 | same                            | Postgres DB `groups`, JWKS URL            |
| notifications | `services/notifications/Dockerfile` | 4003 | same                            | Postgres DB `notifications`, JWKS URL     |
| web           | `apps/web/Dockerfile`               | 3000 | `/api/health`                   | `GATEWAY_URL`                             |

All images are multi-stage `node:24-alpine`, run as a non-root user and define a `HEALTHCHECK`. Only the web app and
the gateway should be reachable from the internet; the three services stay on a private network.
Identity runs with `TRUST_PROXY=true` so its per-client login throttle sees the real client IP: this is safe **only**
because the gateway drops client-supplied forwarding headers and rebuilds `X-Forwarded-For` from its own trusted chain,
and identity is unreachable except through the gateway. The gateway itself must list the load balancer's
addresses/CIDRs in `TRUST_PROXY` (production refuses `true`).

**The web app is a proxy too.** Pages and Server Actions call the gateway from the web server, so without help the
gateway would see the web server's address for every visitor: one shared rate-limit bucket and one login-throttle
key for the whole site. The web app therefore sends the visitor's address as a single `X-Forwarded-For` entry
(`apps/web/src/lib/server/client-ip.ts`), and the gateway must trust the web server's address:

- gateway `TRUST_PROXY` = the web server's address/CIDR **plus** the load balancer's, if it also sits in front of
  the gateway (dev: `loopback`; compose: `172.28.0.10`, the web container's fixed address).
- web `WEB_TRUSTED_PROXY_HOPS` = how many proxies in front of the web app append to `X-Forwarded-For` (usually `1`).
  The visitor is the N-th entry from the right; anything further left was written by the client and is ignored.
  With `0` (local only) Next.js uses the socket address, but a client reaching Next.js directly could supply its
  own header, so production must keep the web app behind a proxy and set `1` or more.
- Invalid or missing addresses are not forwarded; the gateway then falls back to the web server's address.

## 2. Configuration and secrets

Every variable is documented in `.env.example` and validated at start-up (a service refuses to start with an
invalid or missing value; production refuses to start without `DATABASE_URL`).

Generate secrets once per environment and store them in the platform's secret manager (never in git):

```bash
openssl genpkey -algorithm ed25519                         # JWT_PRIVATE_KEY (identity only)
openssl rand -base64 48                                    # IDENTITY_HASH_SECRET (identity only)
# One event key pair per producer (never reuse the JWT key):
openssl genpkey -algorithm ed25519 -out identity-event.pem
openssl pkey -in identity-event.pem -pubout -out identity-event.pub.pem
sed -n 2p identity-event.pem        # IDENTITY_EVENT_PRIVATE_KEY  (identity only)
sed -n 2p identity-event.pub.pem    # IDENTITY_EVENT_PUBLIC_KEY   (groups, notifications)
# ...and the same for groups-event.pem -> GROUPS_EVENT_PRIVATE_KEY / GROUPS_EVENT_PUBLIC_KEY
```

Rotate `JWT_PRIVATE_KEY` by deploying a new key: verifiers fetch identity's JWKS and pick keys by `kid`.

### Event keys (security review F9)

Events are signed with Ed25519. Each producer holds only its own **private** key; each consumer holds only the
**public** keys of the producers it reads from, so no consumer holds anything that can sign an event:

| Service       | `EVENT_SIGNING_KEY` (private, PKCS8) | `EVENT_VERIFY_KEYS` (public, SPKI)                             |
| ------------- | ------------------------------------ | -------------------------------------------------------------- |
| identity      | identity's private key               | — (consumes nothing)                                           |
| groups        | groups' private key                  | `identity:<identity's public key>`                             |
| notifications | — (produces nothing)                 | `identity:<identity's public key>,groups:<groups' public key>` |
| gateway       | —                                    | —                                                              |

Key format: the one-line base64 of the DER (the middle line of the PEM, as above), or the whole PEM with `\n`
escapes. Every service refuses, in any environment, a value that is not an Ed25519 key of the right kind (a
private key in `EVENT_VERIFY_KEYS` included) and the `change-me-...` placeholders from `.env.example` (no key
material is committed anywhere, so there is no published key to block). Production also refuses to start when a
producer has no private key, a consumer lacks a public key for a producer it reads from, one public key is listed
for two producers, a producer's own key pair is listed as another producer's key, or identity's event key is its
`JWT_PRIVATE_KEY`. At start-up each service logs key **fingerprints** (`sha256:<16 hex>`, the same for a private
key and its public half): compare the producer's `event relay started` line with the consumers'
`event verify keys loaded` line.

`IDENTITY_HASH_SECRET` (identity only, at least 32 characters) is the HKDF root of the consent IP hash and the
login-throttle keys. It is separate from the event key so that nothing a consumer holds can compute those hashes.
Rotating it makes old and new consent IP hashes uncorrelatable and resets throttle counters; event keys can be
rotated without touching it.

**Rotating a producer key pair** (no downtime): (1) add the new public key as a second entry for that source on
every consumer (`EVENT_VERIFY_KEYS=identity:<old public>,identity:<new public>,...`) and deploy them; (2) set the
producer's `EVENT_SIGNING_KEY` to the new private key and deploy it; (3) once no event signed with the old key can
still arrive (signatures are valid for 5 minutes and are made at each delivery attempt, so a few minutes after step
2), remove the old entry from the consumers and destroy the old private key. At most two keys per source are
accepted. Only the producer's secret store ever holds a private key; public keys may be shared freely.

### Retention jobs (security review F15)

All run hourly inside the services; no external scheduler is needed.

| Data                                       | Variable (service)                                        | Default |
| ------------------------------------------ | --------------------------------------------------------- | ------- |
| Published outbox events                    | `OUTBOX_RETENTION_DAYS` (identity; groups uses 7)         | 7 days  |
| Dead-lettered outbox events (logged first) | `DEAD_LETTER_RETENTION_DAYS` (identity, groups)           | 30 days |
| Consumer dedupe rows (`processed_events`)  | `PROCESSED_EVENTS_RETENTION_DAYS` (groups, notifications) | 35 days |
| Idempotency keys                           | fixed (groups)                                            | 48 h    |

Keep `PROCESSED_EVENTS_RETENTION_DAYS` longer than the producers' `DEAD_LETTER_RETENTION_DAYS` and
`OUTBOX_RETENTION_DAYS` plus ~69 minutes (the longest automatic retry span): an event re-sent by hand after its dedupe
row was deleted would be applied twice. Investigate dead letters before they expire: the warning
`deleting dead-lettered outbox events past retention` lists the ids, types and attempt counts that are removed.

## 3. Local production-like run (Docker Compose)

```bash
cp .env.example .env        # fill in secrets; generate JWT_PRIVATE_KEY as above
docker compose up --build
# web http://localhost:3000 · gateway http://localhost:4000
```

Compose starts one Postgres 16 server with a database per service (`infra/postgres/init-databases.sh`).

## 4. CI/CD (GitHub Actions)

- `ci.yml` — every push/PR: Node 20 + 24 + 26 matrix (typecheck, lint, format, unit, integration, build), the
  integration suite again on a Postgres 16 service container, Playwright E2E, `npm audit --omit=dev`, and a
  build of all five Docker images (not pushed).
- `codeql.yml` — security-extended analysis on push/PR and weekly.
- Deploys are **off until you turn them on**: set the repository variable `DEPLOY_ENABLED` to `true`
  (Settings → Secrets and variables → Actions → Variables) once a hosting target exists. Until then nothing is pushed
  to GHCR; new GHCR packages are private by default and count against the account's package storage.
- `deploy-development.yml` (branch `develop`) and `deploy-staging.yml` (branch `main`) run **only after CI
  succeeded** for that commit (`workflow_run` + success condition), build all images and push them to GHCR tagged
  with the commit SHA and the environment name. Image paths are lower-cased (`ghcr.io/devagarwal2468/fly_together/…`)
  because registry paths must be lowercase.
- `deploy-production.yml` runs on a version tag `vX.Y.Z`, re-runs the full quality gate on that commit, then (with
  `DEPLOY_ENABLED`) deploys through the `production` GitHub environment — configure **required reviewers** on it.
- The final "roll out" step is a placeholder until a hosting target is chosen (see §6).

### First-time GitHub setup

1. Done 2026-12-12: repository `devagarwal2468/Fly_Together` created and `main`, `develop` pushed.
2. Settings → Environments: create `development`, `staging`, `production`; add required reviewers to production.
3. Settings → Branches: protect `main` and `develop` (PR required, CI status checks required).
4. Enable Dependabot alerts and CodeQL (workflows are already in the repo).

## 5. Database migrations

Each service applies its own committed SQL migrations on start (`drizzle/` folder). For production prefer running
migrations as a separate one-off step before rolling out new containers (set the same image's entrypoint to run
migrations), and keep every migration backwards compatible: **expand → migrate data → contract** across releases,
so old and new containers can run side by side during a rolling deploy.

## 6. Choosing a host

Anything that runs containers works; Kubernetes is not needed at this scale.

- **Managed containers:** AWS ECS Fargate / App Runner, Google Cloud Run, Azure Container Apps, Render, Fly.io.
  Put the three internal services on a private network; expose web and gateway via a load balancer with TLS.
- **Postgres:** a managed instance in an Indian region (e.g. Mumbai/Hyderabad/Delhi regions of the major clouds)
  with automated backups and point-in-time recovery, one database per service, one DB user per service with
  access only to its own database.

## 7. Backup and recovery

- Enable automated daily snapshots **and** point-in-time recovery (WAL archiving) on the managed Postgres.
  Suggested targets: RPO ≤ 5 minutes, RTO ≤ 1 hour (design goals, not measured).
- Keep backups in the same country as the primary data (DPDP / CERT-In log-retention considerations, see
  `docs/research/03-architecture-and-security.md`).
- Run a restore drill every quarter: restore the latest backup into a scratch instance, start the services against
  it, run the system test.
- Services are stateless; the only state is Postgres (plus the identity signing key in the secret manager).

## 8. Before real customers (not optional)

The MVP simulates bookings and payments. Before taking real travellers or money: licensed payment aggregator with
escrow, airline group-desk or accredited-agent arrangement, legal review of terms/refund/privacy copy, a named
grievance officer, DPDP consent and breach runbooks, Redis-backed gateway rate limiting for multiple replicas,
centralised logs/metrics/alerts, and a penetration test. See `docs/research/01-market-and-competitors.md` §6.
