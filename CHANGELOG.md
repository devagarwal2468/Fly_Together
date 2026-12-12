# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added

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
- Transactional outbox with HMAC-signed HTTP delivery, retries, dead letters and lease-based claiming.
- EdDSA access tokens with JWKS, rotating refresh tokens with reuse detection, argon2id passwords (NIST
  SP 800-63B-4 length policy and blocklist), login lockout.
- DPDP-minded consent records (append-only), account erasure propagated to groups and notifications.
- Admin analytics: active groups, passengers grouped, popular routes, conversion funnel, weekly creations.
- Demo seed script, k6 load and concurrency tests, cross-service system test, GitHub Actions CI/CD, Docker
  Compose stack, documentation set.

### Security

- Fixes from the 2026-12-12 internal security review: see `docs/security/`.
