# @ft/notifications-service

Turns domain events into per-user inbox items. Port **4003**. Owns the `notifications` and
`processed_events` tables (see `docs/ARCHITECTURE.md` §2, §3).

## How it works

```
producer outbox ─Ed25519-signed POST─► /internal/events
                                       │ verify x-ft-signature with the source's public key (5 min window)
                                       │ validate DomainEvent envelope (@ft/contracts)
                                       │ BEGIN; insert processed_events (dedupe by event id)
                                       │   notificationsFor(event) → one item per recipient
                                       │   each item → every channel (in-app insert, log placeholders)
                                       └ COMMIT  (any failure rolls back; the producer retries)
```

- `src/services/notifications-for.ts` — pure mapping from event to inbox items (copy lives here).
  | Event                                       | Recipients                                                                                                 |
  | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
  | `user.registered`                           | the new user (welcome)                                                                                     |
  | `group.created`                             | the creator                                                                                                |
  | `group.member_joined` / `group.member_left` | only the joining / leaving user                                                                            |
  | `group.status_changed`                      | every `recipientUserIds` entry, stage-specific copy from `STATUS_LABELS`                                   |
  | `group.quote_added`                         | every recipient: airline, fare per seat (`formatINR`), deadline in IST, "a quote, not a confirmed booking" |
  | `group.quote_responded`                     | the responding user                                                                                        |
- Idempotency is two-layered: `processed_events` (event id) and a unique index on
  `notifications (event_id, user_id)`.
- Channels (`src/channels`): `InAppChannel` always; `LogEmailChannel` / `LogSmsChannel` are
  **placeholders** that only log `{channel, userId, notificationType, eventId, groupId}` — no email
  address, phone number or message body. A real provider should not be called inside the event
  transaction: write a delivery job in the same transaction and send it from a worker.

## HTTP API

All inbox routes need `Authorization: Bearer <access token>` (verified against identity's JWKS).
Queries are always scoped to the token subject.

| Method | Path                                                        | Result                                                                                            |
| ------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| GET    | `/notifications?unreadOnly=true\|false&cursor=&limit=1..50` | `{ items: NotificationDto[], unreadCount, nextCursor }` newest first, keyset cursor               |
| POST   | `/notifications/:id/read`                                   | `NotificationDto`; someone else's id → `404`                                                      |
| POST   | `/notifications/read-all`                                   | `{ updated }`                                                                                     |
| POST   | `/internal/events`                                          | `{ ok, duplicate }`; bad/missing signature `401`, invalid envelope `400` (blocked at the gateway) |
| GET    | `/health/live`, `/health/ready`                             | liveness; readiness pings the database                                                            |

DTOs: `packages/contracts/src/notifications.ts`.

## Configuration

| Env                                   | Default         | Notes                                                                                                                                                                       |
| ------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                | `4003`          |                                                                                                                                                                             |
| `JWKS_URL`                            | — (required)    | e.g. `http://identity:4001/.well-known/jwks.json`                                                                                                                           |
| `EVENT_VERIFY_KEYS`                   | — (required)    | `identity:<identity's public key>,groups:<groups' public key>` (F9); 2 keys per source while rotating. Public keys only: notifications holds nothing that can sign an event |
| `PROCESSED_EVENTS_RETENTION_DAYS`     | `35`            | dedupe rows older than this are deleted hourly (2–365, F15)                                                                                                                 |
| `DATABASE_URL`                        | —               | required in production; without it (dev only) PGlite under `PGLITE_DIR/notifications`                                                                                       |
| `PGLITE_DIR`                          | `.data`         |                                                                                                                                                                             |
| `NOTIFY_EMAIL_LOG` / `NOTIFY_SMS_LOG` | `false`         | enable the log-only placeholder channels                                                                                                                                    |
| `LOG_LEVEL`, `LOG_PRETTY`             | `info`, `false` |                                                                                                                                                                             |

## Scripts

```bash
npm run dev -w @ft/notifications-service          # tsx watch
npm run build -w @ft/notifications-service        # tsup → dist/main.js (@ft/* bundled)
npm run start -w @ft/notifications-service        # node dist/main.js (runs migrations on boot)
npm run typecheck -w @ft/notifications-service
npm run db:generate -w @ft/notifications-service  # drizzle-kit generate after schema changes
npx vitest run services/notifications             # unit + integration (PGlite, real migrations)
```

## Docker

Build from the repo root: `docker build -f services/notifications/Dockerfile -t flytogether/notifications .`
Multi-stage, `node:20-alpine`, runs as the `node` user, `HEALTHCHECK` on `/health/live`.
The image build has not been run on the development machine (no Docker access there).
