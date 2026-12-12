# ADR 0003 — Transactional outbox with signed HTTP delivery (no broker yet)

Date: 2026-12-12 · Status: accepted

## Context

Services must react to each other's changes (e.g. a status change must notify members) without dual-write bugs.
No Redis/Kafka is available locally and event volume is small.

## Decision

Producers write events to an `outbox_events` table **in the same transaction** as the business change. An
`OutboxRelay` POSTs each event to subscriber URLs with an HMAC-SHA256 signature and a 5-minute replay window.
Delivery is at-least-once; consumers dedupe by event id in the same transaction as their side effects. Failures
back off exponentially (cap 10 min) and become dead letters after 15 attempts. Event payloads are validated
against `@ft/contracts` before they are stored.

## Consequences

- No lost or phantom events (an event exists if and only if its transaction committed).
  − Push delivery couples the producer's relay to subscriber URLs. Swap the transport for Redis Streams / NATS
  JetStream when there are more consumers.
- Relays claim batches with a 30 s lease (`FOR UPDATE SKIP LOCKED`), so producers can run several replicas.

## Amendment 2026-12-12 (security review F9, F15)

- **Keys:** the original "one shared secret" became one HMAC key per producer. Consumers verify an event with the
  key of the `source` it claims (`EVENT_VERIFY_KEYS=identity:<key>,groups:<key>`, two keys per source while
  rotating), so one producer's key cannot forge another producer's events. HMAC stayed symmetric: a consumer holding
  identity's key could still forge identity events if it were itself compromised. Superseded by the second
  amendment below.
- **Retention:** dedupe rows (`processed_events`) are kept 35 days and dead letters 30 days (then deleted with a
  warning that lists them); dedupe must outlive both the ~69-minute automatic retry span and any manual re-send of an
  event still in the producer's outbox.
- **Ordering:** delivery order is not guaranteed. Events whose effect depends on order (consent changes) carry a
  per-entity `version`, and consumers apply only a newer version.

## Amendment 2 2026-12-12 (security review F9: asymmetric event signatures)

- **Decision:** events are signed with Ed25519 (`node:crypto`, no new dependency). Each producer holds only its own
  private key (`EVENT_SIGNING_KEY`, PKCS8); consumers hold only public keys (`EVENT_VERIFY_KEYS=source:<SPKI>`, two
  per source while rotating). Header `x-ft-signature: t=<ms>,v2=<base64url signature>`; the old `v1` HMAC header is
  refused. The 5-minute window and the consumer's check order (verify, parse, claimed `source` must be the verifying
  producer, allowed sources per type) and status codes (401, 400, 401, 403) are unchanged.
- **Signed message:** `"FlyTogether event signature v2\n" + t + "\n" + raw body`. The fixed prefix separates
  this use of a key from any other (an access token's JWS signing input is base64url and a dot, never a space or
  newline) and from future formats; `t` is digits only, so the message splits back into (t, body) one way only.
- **Why it closes the forging hole:** a consumer's configuration contains only public keys, which cannot sign, and a
  private key listed as a verify key is refused at start-up. A compromised notifications can therefore no longer
  forge `user.erased` into groups. Not covered: a compromised producer can still sign its own event types; the
  destination is not signed, which is harmless while every subscriber of a producer receives the same events.
- **Encoding:** one-line base64 DER (the PEM body line, fits `.env` and the `source:key` list) or PEM. Keys are
  parsed once at start-up into `KeyObject`s; malformed keys, wrong key types and `change-me` placeholders are refused
  in every environment (no key material is committed, so there is no published key to block by fingerprint).
- **No development fallback:** the old "one shared secret for every source" fallback is removed. With asymmetric
  keys it would mean one key verifying two sources, the hole this closes; `scripts/dev.mjs` and the system test
  generate fresh key pairs at start instead.
- **Key separation:** identity's consent IP hash and login-throttle keys now derive from `IDENTITY_HASH_SECRET`
  (identity only) instead of the event key. Nothing was deployed, so stored `ip_hash` values from earlier test runs
  simply stop matching new ones; no migration.
- **Cost:** one Ed25519 verify took about 0.13 ms on the (loaded) development machine against about 0.005 ms for
  the HMAC. A consumer may try every key it holds (at most 4, notifications during a double rotation), so under 1 ms
  per event: negligible at current event volume.
