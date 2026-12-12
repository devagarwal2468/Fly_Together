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
- Per-producer event keys: `EVENT_SIGNING_SECRET` is each producer's own key, consumers verify with
  `EVENT_VERIFY_KEYS=identity:<key>,groups:<key>` against the claimed source (security review F9).
- Hourly purge of `processed_events` (35 days) and dead-lettered outbox rows (30 days, logged first) (F15).
- Consent withdrawal has an effect: `user.consent_withdrawn` / `user.consent_granted` (versioned), groups refuses
  confirmations with `422 CONSENT_REQUIRED` and cancels unbooked ones; `POST /api/me/consents/{purpose}/grant` and a
  "Give consent again" button on the profile (F8d).
- EdDSA access tokens with JWKS, rotating refresh tokens with reuse detection, argon2id passwords (NIST
  SP 800-63B-4 length policy and blocklist), login lockout.
- DPDP-minded consent records (append-only), account erasure propagated to groups and notifications.
- Admin analytics: active groups, passengers grouped, popular routes, conversion funnel, weekly creations.
- Demo seed script, k6 load and concurrency tests, cross-service system test, GitHub Actions CI/CD, Docker
  Compose stack, documentation set.

### Changed

- Web UI uses native `<dialog>`, Popover API and a small toast stack instead of Radix: 32–40 KB less gzipped JS per
  public page. A popover polyfill loads only on browsers without the API (e.g. Safari < 17 on older iPhones).
- Quote reads never write: expired quotes are filtered by `valid_until` and an hourly job records `EXPIRED`
  (public search throughput 380 → 916 req/s in the same test conditions).
- Seat caps per member (6, at most 25% of a group) and at most 3 open groups per user; 24 h rejoin cooldown.

### Fixed

- The web BFF forwards the visitor's IP, so gateway rate limits and the identity login throttle are per visitor
  instead of shared by the whole site.
- Account erasure keeps seats already ticketed with the airline and never makes an erased user an event recipient.
- Members can no longer change or leave a BOOKED request (`BOOKING_LOCKED`).

### Security

- Fixes from the 2026-12-12 internal security review: see the fix-status table in
  `docs/security/SECURITY_REVIEW_2026-12-12.md` (11 fixed, 4 partly fixed with the remaining work listed).
