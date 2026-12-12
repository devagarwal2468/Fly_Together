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
  rotating), so one producer's key cannot forge another producer's events. HMAC stays symmetric: a consumer holding
  identity's key could still forge identity events if it were itself compromised. Ed25519 signatures (consumers hold
  public keys only) are the next step if that risk matters.
- **Retention:** dedupe rows (`processed_events`) are kept 35 days and dead letters 30 days (then deleted with a
  warning that lists them); dedupe must outlive both the ~69-minute automatic retry span and any manual re-send of an
  event still in the producer's outbox.
- **Ordering:** delivery order is not guaranteed. Events whose effect depends on order (consent changes) carry a
  per-entity `version`, and consumers apply only a newer version.
