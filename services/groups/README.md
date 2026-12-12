# @ft/groups-service

Travel groups for FlyTogether India: group creation with smart matching, join/leave, the status
workflow, admin-entered airline quotes, members' quote responses (booking requests) and the admin
analytics read model. Port **4002**. See `docs/ARCHITECTURE.md` for the overall design.

Honesty rules enforced here:

- Fares are either **estimates** (`estimatedIndividualFare`, `targetGroupFare`) or **admin-entered
  airline quotes**. `GroupDto.fareBasis` says which one a `fareEstimate` uses, and
  `fareEstimateHasBasis` is `false` when an individual-fare estimate has no recorded source.
  Changing the estimate without a new source clears the old source. Savings are never computed
  without an individual-fare estimate (the fields stay `null`).
- Quote terms (deposit %, balance due date, name-submission deadline, cancellation terms, flight
  number, base fare + taxes) are entered by an admin for each quote. Nothing is hard-coded.
- `is_demo` flags demo data. Demo groups never block new group creation, and `/admin/stats`
  leaves them out unless `?includeDemo=true` is passed.
- No money moves. Confirming a quote records a **simulated** commitment through the
  `PaymentProvider` port (`SimulatedCommitmentProvider`, `payment_status = SIMULATED`). No card
  data is ever handled.

## Seat squatting: limits now, verification before launch

Registration needs no verified phone or email, so throwaway accounts could hold every seat of a
group for free (security review F6). The limits above (`TOO_MANY_SEATS`,
`TOO_MANY_ACTIVE_GROUPS`) make that slower and more visible, but they do not stop someone with
many accounts. **Before launch, the real fix is required:** phone/OTP verification before
create and join, plus a refundable deposit per held seat (released on leave before the deadline,
applied to the fare on booking). Until then, operators should treat held seats as provisional.

## Run

```bash
# from the repository root
npm install
# Standalone: no event keys, so incoming events are refused (401) and its own events stay in the
# outbox. `npm run dev` at the root starts the whole stack with freshly generated event keys.
JWKS_URL=http://localhost:4001/.well-known/jwks.json \
npm run dev -w @ft/groups-service          # tsx watch, embedded PGlite under PGLITE_DIR/groups

npm run build -w @ft/groups-service        # tsup bundle → services/groups/dist/main.js
npm run start -w @ft/groups-service        # node dist/main.js (applies migrations on boot)
npm run db:generate -w @ft/groups-service  # drizzle-kit: new SQL migration from src/db/schema.ts
```

Docker (build context = repository root):
`docker build -f services/groups/Dockerfile -t flytogether/groups .`

## Configuration

| Variable                          | Default            | Notes                                                                                                                                                                   |
| --------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT` / `HOST`                   | `4002` / `0.0.0.0` |                                                                                                                                                                         |
| `DATABASE_URL`                    | —                  | Required in production. Without it (dev only) PGlite is used under `PGLITE_DIR/groups`.                                                                                 |
| `JWKS_URL`                        | required           | Identity service JWKS; access tokens are verified with the EdDSA key set.                                                                                               |
| `EVENT_SUBSCRIBERS`               | empty              | Comma-separated `/internal/events` URLs. Empty: events stay in the outbox.                                                                                              |
| `EVENT_SIGNING_KEY`               | required in prod   | groups' own Ed25519 private key (PKCS8, base64 DER or PEM); signs the events groups produces (F9). Also required whenever `EVENT_SUBSCRIBERS` is set.                   |
| `EVENT_VERIFY_KEYS`               | required in prod   | `identity:<identity's public key>` (a second `identity:` entry while rotating). Public keys only; a private key is refused. Empty (dev): every incoming event gets 401. |
| `PROCESSED_EVENTS_RETENTION_DAYS` | `35`               | Consumer dedupe rows older than this are deleted hourly (2–365, F15).                                                                                                   |
| `DEAD_LETTER_RETENTION_DAYS`      | `30`               | Dead-lettered outbox events are deleted this long after they died, logged first.                                                                                        |
| `PLATFORM_FEE_PER_SEAT_PAISE`     | `19900`            |                                                                                                                                                                         |
| `FEE_TAX_BPS`                     | `0`                | Tax on the platform fee, basis points (1800 = 18%).                                                                                                                     |
| `DEFAULT_MIN_GROUP_SIZE`          | `10`               | Matches typical airline group thresholds.                                                                                                                               |
| `DEFAULT_TARGET_SIZE`             | `40`               |                                                                                                                                                                         |
| `BOOKING_DEADLINE_DAYS_BEFORE`    | `21`               | Deadline = travel date − N days at 23:59 IST, never sooner than now + 24h.                                                                                              |
| `MAX_BOOKING_HORIZON_DAYS`        | `330`              |                                                                                                                                                                         |
| `MATCH_TOLERANCE_DAYS`            | `0`                | Used by search when `toleranceDays` is not given.                                                                                                                       |
| `MAX_ACTIVE_GROUPS_PER_USER`      | `3`                | Open groups (not booked/cancelled) one user may be in, creating included. 1–100.                                                                                        |
| `MAX_SEATS_PER_MEMBER`            | `6`                | Seats one member may hold in one group, creator included. 1–9.                                                                                                          |
| `REJOIN_COOLDOWN_HOURS`           | `24`               | After leaving, the same group cannot be joined again for this long (0 disables). 0–720.                                                                                 |
| `MAX_MEMBER_SHARE_BPS`            | `2500`             | Share of `targetSize` one member may hold (25%), never capped below 2 seats.                                                                                            |
| `MIGRATIONS_DIR`                  | `./drizzle`        | Override only if migrations live elsewhere.                                                                                                                             |

## API

All errors use the shared envelope `{ error: { code, message, reason?, details?, requestId } }`.
Money is integer paise; travel dates are `YYYY-MM-DD`.

Public (token optional):

| Method & path                                                    | Notes                                                                                                                                                             |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /groups/search?from&to&date&returnDate&seats&toleranceDays` | `{ groups }` ranked by the domain matcher; joinable, before deadline, enough free seats.                                                                          |
| `GET /groups/featured?limit=6`                                   | Open groups with most seats, soonest first (max 24).                                                                                                              |
| `GET /groups/:id`                                                | `GroupDto` with `activeQuote`, `fareEstimate`, `fareBasis`; `myMembership` when signed in.                                                                        |
| `GET /groups/:id/members`                                        | Members/admins: `{ count, members: [{ displayName, seats, joinedAt }] }` ("Asha R." if opted in, else "Traveller"); others `{ count }`. Never phones or ID names. |

Signed in:

| Method & path                     | Notes                                                                                                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /groups`                    | 201. 409 `MATCHING_GROUP_EXISTS` `{ details: { groupIds } }` if a joinable group with the same route + dates exists (no force option). 422 `TRAVEL_DATE_IN_PAST`, `TRAVEL_DATE_BEYOND_HORIZON`, `TRAVEL_TOO_SOON`.                              |
| `POST /groups/:id/join`           | 409 `ALREADY_MEMBER`; 422 `GROUP_FULL`, `DEADLINE_PASSED`, `GROUP_CLOSED`, `TOO_MANY_SEATS`, `TOO_MANY_ACTIVE_GROUPS`.                                                                                                                          |
| `POST /groups/:id/leave`          | 422 `NOT_A_MEMBER`, `BOOKING_LOCKED` (booked request or booked group), `GROUP_CLOSED` (cancelled). Cancels my confirmed request.                                                                                                                |
| `GET /me/groups`                  | My active memberships, fare breakdown for my seats.                                                                                                                                                                                             |
| `POST /groups/:id/quote-response` | `{ decision: "REJECT" }` or `{ decision: "CONFIRM", passengers: [{ fullName }], namesMatchGovernmentId: true }` with one name per seat. 403 for non-members; 422 `QUOTE_RESPONSE_CLOSED`, `NO_ACTIVE_QUOTE`, `QUOTE_EXPIRED`, `BOOKING_LOCKED`. |
| `GET /me/bookings`                | My booking requests (without passenger names).                                                                                                                                                                                                  |
| `POST /bookings/:id/cancel`       | Owner only (404 otherwise). 422 `BOOKING_LOCKED` once booked (refunds are offline).                                                                                                                                                             |

`POST /groups`, `/join`, `/quote-response`, `/leave`, `/bookings/:id/cancel` and
`/admin/groups/:id/quotes` accept `Idempotency-Key`: same key + same body
replays the stored response (`idempotent-replayed: true`); a different body gets 422
`IDEMPOTENCY_KEY_REUSED`; a still-running duplicate gets 409 `IDEMPOTENCY_IN_PROGRESS`. Only
successful responses are stored.

Admin (role permissions from `@ft/domain`):

| Method & path                                                            | Notes                                                                                                                                                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/groups?status&cursor&limit`                                  | Keyset pagination (`nextCursor`).                                                                                                                                             |
| `PATCH /admin/groups/:id`                                                | 422 `GROUP_CLOSED` (booked/cancelled), `TARGET_BELOW_SEATS_TAKEN`, `MIN_ABOVE_TARGET`, `DEADLINE_IN_PAST`, `DEADLINE_AFTER_TRAVEL`; re-applies the automatic status.          |
| `POST /admin/groups/:id/status`                                          | Domain workflow (422 `INVALID_TRANSITION`, `MIN_NOT_REACHED`, `NO_ACTIVE_QUOTE`, `NO_CONFIRMED_PASSENGERS`). `BOOKING_CONFIRMED` books confirmations and drops everyone else. |
| `POST /admin/groups/:id/quotes`                                          | 201. Replaces the active quote (superseded, decisions reset, open confirmations cancelled). 422 `QUOTE_NOT_ALLOWED`, `QUOTE_ALREADY_EXPIRED`.                                 |
| `GET /admin/groups/:id/passengers`                                       | Full names, phones, seats, decision, joinedAt, names as on government ID.                                                                                                     |
| `GET /admin/bookings?status&groupId&limit` / `PATCH /admin/bookings/:id` | CONFIRMED → BOOKED/CANCELLED, BOOKED → CANCELLED.                                                                                                                             |
| `GET /admin/stats?includeDemo`                                           | Totals, groups by status, top-5 routes by seats, conversion funnel, groups created per week (8 weeks, Monday IST).                                                            |

## Erasure (`user.erased`)

The handler records the id in `erased_users`, marks every active membership `LEFT` through the
leave path (seats released, unbooked requests cancelled, automatic status rule) without emitting
events, anonymises member rows and drops passenger names except on `BOOKED` requests. Any request
whose token belongs to an erased user gets 401.

## Events (transactional outbox)

`group.created`, `group.member_joined`, `group.member_left`, `group.status_changed`,
`group.quote_added`, `group.quote_responded`, written in the same transaction as the change.
`recipientUserIds` = active members (plus the leaver, or members dropped at booking).
Automatic `GATHERING ⇄ MIN_REACHED` changes emit `group.status_changed` only the first time the
group reaches its minimum (`min_reached_at`); later automatic flips are recorded in history only.

## Tests

```bash
npx vitest run services/groups            # unit (pure helpers, no database) + integration (PGlite: services + app.inject)
```
