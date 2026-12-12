# FlyTogether India: database schema

This document describes the databases of the three stateful services as they exist on branch `develop`. The **SQL
migrations in `services/*/drizzle/*.sql` are the source of truth**; `services/*/src/db/schema.ts` (Drizzle) is what
generates them. The gateway owns no data.

Where the code is ambiguous or inconsistent, this document says so in a **Note**.

---

## 1. Ownership and conventions

### 1.1 Database per service

| Service       | Database        | Tables                                                                                                                                                                                   | Migrations                                                                                                                                       |
| ------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| identity      | `identity`      | `users`, `refresh_tokens`, `consents`, `login_throttle`, `outbox_events`                                                                                                                 | `0000_init`, `0001_consents_append_only` (hand-written trigger), `0002_login_throttle`                                                           |
| groups        | `groups`        | `travel_groups`, `group_members`, `airline_quotes`, `booking_requests`, `group_status_history`, `idempotency_keys`, `erased_users`, `user_consents`, `outbox_events`, `processed_events` | `0000_init`, `0001_quote_terms_and_passenger_names`, `0002_processed_events` … `0005`, `0006_processed_events_purge_index`, `0007_user_consents` |
| notifications | `notifications` | `notifications`, `processed_events`                                                                                                                                                      | `0000_init`, `0001_processed_events_purge_index`                                                                                                 |

- Each service connects only to its own database (`DATABASE_URL`). `docker-compose.yml` runs one Postgres 16 server, and
  `infra/postgres/init-databases.sh` creates the three databases on first start.
- **No cross-service foreign keys.** Columns that refer to another service's data are plain values: `user_id`,
  `created_by`, `changed_by` in groups and `user_id` in notifications hold identity user ids, with no constraint.
  Cross-service data travels only in events (`outbox_events` → `POST /internal/events` → `processed_events`) or API calls.
- `outbox_events` and `processed_events` are defined once in `packages/platform/src/outbox.ts` and re-exported by each
  service's `schema.ts`. Each service has only the table(s) it needs: identity produces events only; notifications consumes
  only; groups does both.
- Local development without `DATABASE_URL` uses **PGlite** (embedded PostgreSQL) in `PGLITE_DIR/<service>` (default
  `.data/<service>`). The same migrations run on both. `DATABASE_URL` is required when `NODE_ENV=production`.

### 1.2 Money and dates

| Kind         | Column type                       | Convention                                                                                                                                                    |
| ------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money        | `integer`                         | **Integer paise** (₹1 = 100 paise), ADR 0005. Per-seat amounts are capped at 100,000,000 paise by the API (`Paise`); totals are per-seat × seats (≤ 9 seats). |
| Rates        | `integer`                         | Basis points (`deposit_percent_bps`: 2500 = 25 %).                                                                                                            |
| Calendar day | `date` (Drizzle `mode: 'string'`) | `YYYY-MM-DD`, read and written as strings, no time zone (`travel_date`, `return_date`, `individual_fare_observed_at`). Business "today" is IST.               |
| Instant      | `timestamp with time zone`        | Every timestamp column. Written from JS `Date` (millisecond precision) or `now()` default (microsecond precision).                                            |
| Ids          | `uuid`                            | `gen_random_uuid()` default, except `outbox_events.id` (set by code) and `notifications.user_id`/`group_id` (`text`).                                         |
| Enumerations | `text` + `CHECK ... IN (...)`     | Only `users.role` is a real Postgres enum (`user_role`).                                                                                                      |

> **Note:** `integer` is 32-bit (max 2,147,483,647 paise ≈ ₹2.14 crore). That is enough for the API limits (9 seats ×
> ₹10 lakh = ₹90 lakh) but there is no database check enforcing an upper bound or non-negative amounts on
> `booking_requests` and `airline_quotes` money columns other than `fare_per_seat > 0`.

---

## 2. identity

### 2.1 `users`

| Column               | Type                               | Null | Default             | Notes                                                                               |
| -------------------- | ---------------------------------- | ---- | ------------------- | ----------------------------------------------------------------------------------- |
| `id`                 | uuid                               | no   | `gen_random_uuid()` | PK                                                                                  |
| `email`              | varchar(254)                       | no   |                     | unique `users_email_unique`; check `users_email_lowercase` (`email = lower(email)`) |
| `name`               | varchar(80)                        | no   |                     |                                                                                     |
| `phone`              | varchar(16)                        | yes  |                     | `+91XXXXXXXXXX`; verified when `phone_verified_at` is set                           |
| `phone_verified_at`  | timestamptz                        | yes  |                     | set when the number was confirmed with a one-time code (F6); cleared on erasure     |
| `home_city_code`     | varchar(3)                         | yes  |                     | IATA code, validated in code only                                                   |
| `password_hash`      | text                               | no   |                     | argon2 PHC string; `'!erased'` after erasure                                        |
| `role`               | `user_role` enum (`USER`, `ADMIN`) | no   | `'USER'`            |                                                                                     |
| `failed_login_count` | integer                            | no   | `0`                 | **deprecated** (unused since `login_throttle`, F3); drop in a later release         |
| `locked_until`       | timestamptz                        | yes  |                     | **deprecated**, as above                                                            |
| `erased_at`          | timestamptz                        | yes  |                     | set on erasure                                                                      |
| `created_at`         | timestamptz                        | no   | `now()`             |                                                                                     |
| `updated_at`         | timestamptz                        | no   | `now()`             | maintained by code (no trigger)                                                     |

Indexes: PK; unique `users_email_unique (email)`; `users_created_at_id_idx (created_at, id)` for keyset pagination of the
admin user list; partial unique `users_verified_phone_unique (phone) WHERE phone_verified_at IS NOT NULL`, so a verified
number belongs to one account (erased accounts have no phone; unverified numbers may repeat).

### 2.2 `refresh_tokens`

| Column           | Type        | Null | Default             | Notes                                                         |
| ---------------- | ----------- | ---- | ------------------- | ------------------------------------------------------------- |
| `id`             | uuid        | no   | `gen_random_uuid()` | PK                                                            |
| `user_id`        | uuid        | no   |                     | FK → `users.id` **ON DELETE CASCADE**                         |
| `token_hash`     | varchar(64) | no   |                     | SHA-256 hex of the token; unique `refresh_tokens_hash_unique` |
| `family_id`      | uuid        | no   |                     | rotation family (reuse detection revokes the family)          |
| `expires_at`     | timestamptz | no   |                     |                                                               |
| `revoked_at`     | timestamptz | yes  |                     |                                                               |
| `replaced_by_id` | uuid        | yes  |                     | FK → `refresh_tokens.id` **ON DELETE SET NULL**               |
| `created_at`     | timestamptz | no   | `now()`             |                                                               |

Indexes: PK; unique `refresh_tokens_hash_unique (token_hash)`; `refresh_tokens_family_idx (family_id)`;
`refresh_tokens_user_idx (user_id)`.

### 2.3 `consents` (append-only)

| Column           | Type        | Null | Default             | Notes                                                                           |
| ---------------- | ----------- | ---- | ------------------- | ------------------------------------------------------------------------------- |
| `id`             | uuid        | no   | `gen_random_uuid()` | PK                                                                              |
| `user_id`        | uuid        | no   |                     | FK → `users.id` ON DELETE NO ACTION                                             |
| `purpose`        | text        | no   |                     | `account` or `group-booking-data-sharing` (no CHECK; validated by the API enum) |
| `policy_version` | text        | no   |                     | `POLICY_VERSION` config at grant time                                           |
| `granted_at`     | timestamptz | no   |                     |                                                                                 |
| `withdrawn_at`   | timestamptz | yes  |                     |                                                                                 |
| `ip_hash`        | varchar(64) | yes  |                     | HMAC-SHA256 of the client IP, key derived by HKDF from `IDENTITY_HASH_SECRET`   |

Indexes: PK; `consents_user_idx (user_id, granted_at)`.

**Trigger** (migration `0001_consents_append_only.sql`, hand-written, not represented in `schema.ts`):
`consents_append_only_trg BEFORE UPDATE OR DELETE ON consents FOR EACH ROW EXECUTE FUNCTION consents_append_only()`.
The function raises an exception on any `DELETE`, and on any `UPDATE` that changes a column other than `withdrawn_at`,
changes an already-set `withdrawn_at`, or sets it back to `NULL`. So the only permitted change is `withdrawn_at`
`NULL → timestamp`, once.

> **Note:** because `consents.user_id` has `ON DELETE NO ACTION` and consents can never be deleted, a `users` row with
> consents can never be deleted either. The code never deletes users (erasure anonymises), so `refresh_tokens`'
> `ON DELETE CASCADE` is effectively unused.

> **Note:** the IP-hash key is derived from `IDENTITY_HASH_SECRET` (identity only; until 2026-12-12 it came from the
> event key, which consumers also held). Rotating it changes the hash of the same IP, so old and new consent records
> can no longer be correlated by IP. Hashes written before the switch do not match new ones (nothing was deployed).

> **Note:** in `docker-compose.yml` identity runs with `TRUST_PROXY: 'true'` (it is reachable only from the gateway on the
> internal network), and the gateway trusts only the web container (`172.28.0.10`), so `req.ip` and therefore
> `ip_hash` are the visitor's address forwarded by the web BFF, not a container address.

### 2.3a `login_throttle`

Failed sign-in counters (fixed 15-minute window). Keys are HMAC-SHA256 hex values (key derived with HKDF from
`IDENTITY_HASH_SECRET`, label `login-throttle`) of the email, and of the email plus client IP, so the table holds no
email or IP and unknown emails are counted exactly like registered ones.

| Column              | Type        | Null | Default | Notes                                                          |
| ------------------- | ----------- | ---- | ------- | -------------------------------------------------------------- |
| `key`               | varchar(64) | no   |         | PK, HMAC hex                                                   |
| `failed_count`      | integer     | no   |         | attempts in the window, counted before the password is checked |
| `window_started_at` | timestamptz | no   |         | a new window starts after 15 min or when a lock expired        |
| `locked_until`      | timestamptz | yes  |         | set when the limit (5 per client, 50 per email) is exceeded    |
| `updated_at`        | timestamptz | no   |         | rows untouched for a day and not locked are purged hourly      |

Index: `login_throttle_updated_at_idx (updated_at)`.

### 2.3b `phone_verifications` (F6)

The pending one-time code of each account (at most one; a new request replaces it). The code itself is never stored.

| Column       | Type        | Null | Default | Notes                                                                                   |
| ------------ | ----------- | ---- | ------- | --------------------------------------------------------------------------------------- |
| `user_id`    | uuid        | no   |         | PK, FK `users.id` (cascade)                                                             |
| `phone`      | varchar(16) | no   |         | the number the code was sent to (`+91XXXXXXXXXX`)                                       |
| `code_hash`  | varchar(64) | no   |         | HMAC-SHA256 hex of (user id, number, code); key from `PHONE_OTP_SECRET` via HKDF        |
| `attempts`   | integer     | no   | `0`     | wrong codes so far, counted before each comparison; at 5 the code can never match again |
| `expires_at` | timestamptz | no   |         | sent + 10 min                                                                           |
| `sent_at`    | timestamptz | no   |         | the 60 s resend cooldown counts from here                                               |

Index: `phone_verifications_expires_at_idx (expires_at)`. Rows are deleted on success, on erasure, and hourly once
expired.

### 2.3c `phone_send_counters` (F6)

Daily SMS budgets in a fixed 24 h window: 5 per account, 5 per number, `PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY` (30) per
client IP. Keys are HMAC-SHA256 hex values (HKDF label `phone-otp-counter`) of the kind and value, so the table holds no
number or IP.

| Column              | Type        | Null | Default | Notes                                     |
| ------------------- | ----------- | ---- | ------- | ----------------------------------------- |
| `key`               | varchar(64) | no   |         | PK, HMAC hex                              |
| `sent_count`        | integer     | no   |         | codes sent in the window                  |
| `window_started_at` | timestamptz | no   |         | rows whose window ended are purged hourly |

Index: `phone_send_counters_window_idx (window_started_at)`.

### 2.4 `outbox_events` (identity, same definition in groups)

| Column            | Type        | Null | Default | Notes                                         |
| ----------------- | ----------- | ---- | ------- | --------------------------------------------- |
| `id`              | uuid        | no   |         | PK, event id (set by code)                    |
| `type`            | varchar(80) | no   |         | event type                                    |
| `source`          | varchar(40) | no   |         | `identity` or `groups`                        |
| `payload`         | jsonb       | no   |         | validated against `DomainEvent` before insert |
| `occurred_at`     | timestamptz | no   |         |                                               |
| `published_at`    | timestamptz | yes  |         | set when every subscriber accepted            |
| `attempts`        | integer     | no   | `0`     |                                               |
| `next_attempt_at` | timestamptz | no   |         | backoff and 30 s claim lease                  |
| `last_error`      | text        | yes  |         | truncated to 500 chars                        |
| `dead_at`         | timestamptz | yes  |         | dead letter after 15 attempts                 |

Index: `outbox_pending_idx (published_at, next_attempt_at)`. Retention (§8): published rows 7 days, dead letters 30 days
(`DEAD_LETTER_RETENTION_DAYS`, deleted with a warning that lists them). The hourly dead-letter delete filters on
`dead_at` without an index of its own; dead letters are rare and the table is kept small by the published-row purge, so
a scan is acceptable at this size (add a partial index on `dead_at` if the table grows).

### 2.5 ER diagram

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "user_id (cascade)"
    users ||--o{ consents : "user_id (no action)"
    users ||--o| phone_verifications : "user_id (cascade)"
    refresh_tokens |o--o| refresh_tokens : "replaced_by_id (set null)"
    users {
        uuid id PK
        varchar email UK "lowercase check"
        varchar name
        varchar phone "unique when verified"
        timestamptz phone_verified_at
        varchar home_city_code
        text password_hash
        user_role role
        int failed_login_count
        timestamptz locked_until
        timestamptz erased_at
        timestamptz created_at
        timestamptz updated_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id FK
        timestamptz created_at
    }
    phone_verifications {
        uuid user_id PK
        varchar phone
        varchar code_hash
        int attempts
        timestamptz expires_at
        timestamptz sent_at
    }
    phone_send_counters {
        varchar key PK
        int sent_count
        timestamptz window_started_at
    }
    consents {
        uuid id PK
        uuid user_id FK
        text purpose
        text policy_version
        timestamptz granted_at
        timestamptz withdrawn_at
        varchar ip_hash
    }
    outbox_events {
        uuid id PK
        varchar type
        varchar source
        jsonb payload
        timestamptz occurred_at
        timestamptz published_at
        int attempts
        timestamptz next_attempt_at
        text last_error
        timestamptz dead_at
    }
```

---

## 3. groups

### 3.1 `travel_groups`

| Column                            | Type         | Null | Default             | Notes                                                                                                 |
| --------------------------------- | ------------ | ---- | ------------------- | ----------------------------------------------------------------------------------------------------- |
| `id`                              | uuid         | no   | `gen_random_uuid()` | PK                                                                                                    |
| `title`                           | varchar(80)  | no   |                     |                                                                                                       |
| `origin_code`, `destination_code` | varchar(3)   | no   |                     | IATA                                                                                                  |
| `travel_date`                     | date         | no   |                     |                                                                                                       |
| `return_date`                     | date         | yes  |                     |                                                                                                       |
| `preferred_airline`               | varchar(60)  | yes  |                     |                                                                                                       |
| `min_group_size`                  | integer      | no   |                     |                                                                                                       |
| `target_size`                     | integer      | no   |                     |                                                                                                       |
| `seats_taken`                     | integer      | no   | `0`                 | seats held by ACTIVE members                                                                          |
| `member_count`                    | integer      | no   | `0`                 | ACTIVE members                                                                                        |
| `estimated_individual_fare`       | integer      | yes  |                     | paise per seat, estimate                                                                              |
| `individual_fare_basis`           | varchar(200) | yes  |                     | added in `0001`                                                                                       |
| `individual_fare_observed_at`     | date         | yes  |                     | added in `0001`                                                                                       |
| `target_group_fare`               | integer      | yes  |                     | paise per seat, target estimate                                                                       |
| `booking_deadline`                | timestamptz  | no   |                     |                                                                                                       |
| `status`                          | text         | no   | `'GATHERING'`       |                                                                                                       |
| `is_demo`                         | boolean      | no   | `false`             |                                                                                                       |
| `min_reached_at`                  | timestamptz  | yes  |                     | `0003`; first arrival at `MIN_REACHED` (backfilled from history); later automatic flips emit no event |
| `created_by`                      | uuid         | no   |                     | identity user id (no FK)                                                                              |
| `version`                         | integer      | no   | `1`                 | incremented on every update                                                                           |
| `created_at`, `updated_at`        | timestamptz  | no   | `now()`             | `updated_at` maintained by code                                                                       |

Checks:

| Name                               | Expression                                                                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `travel_groups_seats_check`        | `seats_taken >= 0 AND seats_taken <= target_size` (the database-level overbooking guard)                                              |
| `travel_groups_member_count_check` | `member_count >= 0`                                                                                                                   |
| `travel_groups_sizes_check`        | `min_group_size >= 2 AND min_group_size <= target_size` (was `>= 1` before `0005`, which raised any lower value to 2)                 |
| `travel_groups_status_check`       | `status IN ('GATHERING','MIN_REACHED','REQUESTING_QUOTES','QUOTE_RECEIVED','PASSENGER_CONFIRMATION','BOOKING_CONFIRMED','CANCELLED')` |
| `travel_groups_fares_check`        | both fare columns `NULL` or `>= 0`                                                                                                    |
| `travel_groups_return_check`       | `return_date IS NULL OR return_date >= travel_date`                                                                                   |

Indexes: PK; `travel_groups_search_idx (origin_code, destination_code, travel_date, status)`;
`travel_groups_created_idx (created_at, id)` (admin keyset list).

Concurrency: joins use a conditional `UPDATE … SET seats_taken = seats_taken + n WHERE seats_taken + n <= target_size AND
status IN (joinable) AND booking_deadline > now`. Group creation takes `pg_advisory_xact_lock(hashtext('<origin>:<dest>:
<travel_date>:<return_date>'))` so two identical creations converge on one group. Other writes lock the row with
`SELECT … FOR UPDATE`.

Lock order (every write transaction): **group, then member, then booking**. Booking cancel and the admin booking update
lock the owning group first (`SELECT … FROM travel_groups WHERE id = (SELECT group_id FROM booking_requests WHERE id = $1)
FOR UPDATE`) and only then read the booking row, so a decision made on a stale status is impossible. Booking status
writes are also conditional (`UPDATE … WHERE id = $1 AND status = <expected>`).

> **Note:** `version` is incremented on every write but never read, so there is no optimistic-concurrency check.

### 3.2 `group_members`

| Column                  | Type        | Null | Default             | Notes                                           |
| ----------------------- | ----------- | ---- | ------------------- | ----------------------------------------------- |
| `id`                    | uuid        | no   | `gen_random_uuid()` | PK                                              |
| `group_id`              | uuid        | no   |                     | FK → `travel_groups.id` ON DELETE CASCADE       |
| `user_id`               | uuid        | no   |                     | identity user id (no FK)                        |
| `display_name`          | varchar(80) | no   |                     | `name` claim from the access token at join time |
| `seats`                 | integer     | no   |                     |                                                 |
| `share_name_with_group` | boolean     | no   | `false`             |                                                 |
| `contact_phone`         | varchar(16) | yes  |                     |                                                 |
| `max_acceptable_fare`   | integer     | yes  |                     | paise; set only for the creator                 |
| `status`                | text        | no   | `'ACTIVE'`          |                                                 |
| `quote_decision`        | text        | yes  |                     | decision on the active quote                    |
| `decided_at`            | timestamptz | yes  |                     |                                                 |
| `joined_at`             | timestamptz | no   | `now()`             |                                                 |
| `left_at`               | timestamptz | yes  |                     | also set when DROPPED                           |

Checks: `group_members_seats_check` (`seats BETWEEN 1 AND 9`); `group_members_status_check` (`status IN ('ACTIVE','LEFT',
'DROPPED')`); `group_members_decision_check` (`quote_decision IS NULL OR quote_decision IN ('CONFIRM','REJECT')`).

Indexes: PK; **partial unique** `group_members_active_uq (group_id, user_id) WHERE status = 'ACTIVE'` (one active
membership per user per group; a user may rejoin after leaving); `group_members_user_idx (user_id, status)`.

### 3.3 `airline_quotes`

| Column                             | Type         | Null | Default             | Notes                                     |
| ---------------------------------- | ------------ | ---- | ------------------- | ----------------------------------------- |
| `id`                               | uuid         | no   | `gen_random_uuid()` | PK                                        |
| `group_id`                         | uuid         | no   |                     | FK → `travel_groups.id` ON DELETE CASCADE |
| `airline`                          | varchar(60)  | no   |                     |                                           |
| `flight_details`                   | varchar(200) | yes  |                     |                                           |
| `fare_per_seat`                    | integer      | no   |                     | paise, all-inclusive                      |
| `seats_offered`                    | integer      | yes  |                     |                                           |
| `valid_until`                      | timestamptz  | no   |                     |                                           |
| `conditions`                       | text         | yes  |                     |                                           |
| `base_fare_per_seat`               | integer      | yes  |                     | `0001`                                    |
| `taxes_and_fees_per_seat`          | integer      | yes  |                     | `0001`                                    |
| `deposit_percent_bps`              | integer      | yes  |                     | `0001`                                    |
| `balance_due_at`                   | timestamptz  | yes  |                     | `0001`                                    |
| `name_submission_deadline`         | timestamptz  | yes  |                     | `0001`                                    |
| `cancellation_terms`               | text         | yes  |                     | `0001`                                    |
| `flight_number`                    | varchar(12)  | yes  |                     | `0001`                                    |
| `best_individual_fare_at_quote`    | integer      | yes  |                     | `0001`, paise                             |
| `best_individual_fare_observed_at` | timestamptz  | yes  |                     | `0001`                                    |
| `status`                           | text         | no   | `'ACTIVE'`          |                                           |
| `created_by`                       | uuid         | no   |                     | admin user id (no FK)                     |
| `created_at`                       | timestamptz  | no   | `now()`             |                                           |

Checks: `airline_quotes_fare_check` (`fare_per_seat > 0`); `airline_quotes_status_check` (`status IN ('ACTIVE',
'SUPERSEDED','EXPIRED')`); `airline_quotes_deposit_check` (`NULL` or 0–10000, `0001`); `airline_quotes_itemised_check`
(`base_fare_per_seat + taxes_and_fees_per_seat = fare_per_seat` when both are set, `0001`).

Indexes: PK; `airline_quotes_group_idx (group_id, status)`; **partial unique** `airline_quotes_one_active_uq (group_id)
WHERE status = 'ACTIVE'` (at most one active quote per group).

Expiry: every read of a group's active quote filters `status = 'ACTIVE' AND valid_until > now`, so an expired quote
disappears at `valid_until` without any write (public reads stay read-only and can run on a replica). Write paths answer
`QUOTE_EXPIRED`, and an hourly job (`expireStaleQuotes`) sets `status = 'EXPIRED'` on `ACTIVE` rows past `valid_until`.

> **Note:** `travel_groups.individual_fare_observed_at` is a `date`, while the similar
> `airline_quotes.best_individual_fare_observed_at` is a `timestamptz`.

### 3.4 `booking_requests`

| Column                                                               | Type               | Null | Default             | Notes                                                       |
| -------------------------------------------------------------------- | ------------------ | ---- | ------------------- | ----------------------------------------------------------- |
| `id`                                                                 | uuid               | no   | `gen_random_uuid()` | PK (code supplies it so the payment reference can use it)   |
| `group_id`                                                           | uuid               | no   |                     | FK → `travel_groups.id` ON DELETE CASCADE                   |
| `member_id`                                                          | uuid               | no   |                     | FK → `group_members.id` ON DELETE CASCADE                   |
| `user_id`                                                            | uuid               | no   |                     | identity user id (no FK; duplicates the member's `user_id`) |
| `quote_id`                                                           | uuid               | no   |                     | FK → `airline_quotes.id` ON DELETE CASCADE                  |
| `seats`                                                              | integer            | no   |                     |                                                             |
| `fare_per_seat`                                                      | integer            | no   |                     | snapshot, paise                                             |
| `individual_fare_per_seat`                                           | integer            | yes  |                     | snapshot                                                    |
| `group_fare_total`, `platform_fee_total`, `fee_tax`, `total_payable` | integer            | no   |                     | snapshot, paise                                             |
| `individual_fare_total`, `estimated_saving`                          | integer            | yes  |                     | null when no individual estimate was known                  |
| `status`                                                             | text               | no   |                     |                                                             |
| `payment_status`                                                     | text               | no   | `'NONE'`            |                                                             |
| `payment_reference`                                                  | varchar(80)        | yes  |                     | `SIM-<uuid>` from the simulated provider                    |
| `passenger_names`                                                    | jsonb (`string[]`) | yes  |                     | `0001`; names as on government ID, one per seat             |
| `created_at`, `updated_at`                                           | timestamptz        | no   | `now()`             |                                                             |

Constraints: unique `booking_requests_member_quote_uq (member_id, quote_id)` (one response per member per quote; a new
response replaces the row); `booking_requests_status_check` (`status IN ('CONFIRMED','DECLINED','BOOKED','CANCELLED')`);
`booking_requests_payment_check` (`payment_status IN ('NONE','SIMULATED')`).

Indexes: PK; unique `(member_id, quote_id)`; `booking_requests_user_idx (user_id, created_at)`;
`booking_requests_group_idx (group_id, status)`.

### 3.5 `group_status_history`

| Column        | Type        | Null | Default             | Notes                                     |
| ------------- | ----------- | ---- | ------------------- | ----------------------------------------- |
| `id`          | uuid        | no   | `gen_random_uuid()` | PK                                        |
| `group_id`    | uuid        | no   |                     | FK → `travel_groups.id` ON DELETE CASCADE |
| `from_status` | text        | yes  |                     | `NULL` for the creation entry             |
| `to_status`   | text        | no   |                     |                                           |
| `note`        | text        | yes  |                     | free text, may be written by an admin     |
| `changed_by`  | uuid        | yes  |                     | `NULL` for automatic changes              |
| `changed_at`  | timestamptz | no   | `now()`             |                                           |

Index: `group_status_history_group_idx (group_id, changed_at)`. No status CHECK here (unlike `travel_groups`).

### 3.6 `idempotency_keys`

| Column          | Type         | Null | Default | Notes                                                             |
| --------------- | ------------ | ---- | ------- | ----------------------------------------------------------------- |
| `user_id`       | uuid         | no   |         | PK part 1                                                         |
| `key`           | varchar(255) | no   |         | PK part 2                                                         |
| `route`         | varchar(200) | no   |         | `"<METHOD> <path>"`                                               |
| `request_hash`  | varchar(64)  | no   |         | SHA-256 hex of route + canonical validated input                  |
| `status_code`   | integer      | yes  |         | `NULL` while the first request is in progress                     |
| `response_body` | jsonb        | yes  |         | stored 2xx response                                               |
| `created_at`    | timestamptz  | no   | `now()` | reservations older than 5 min without a result count as abandoned |

PK `idempotency_keys_user_id_key_pk (user_id, key)`. No other index. Rows older than 48 h are deleted every hour by
`startIdempotencyPurge` (started in `main.ts`; `purgeIdempotencyKeys` in `repositories/idempotency-store.ts`), a
sequential scan that is cheap at this table's size.

### 3.7 `erased_users`

Added in `0004`. Fed by the `user.erased` event; read on every authenticated request (primary-key lookup).

| Column      | Type        | Null | Default | Notes                         |
| ----------- | ----------- | ---- | ------- | ----------------------------- |
| `user_id`   | uuid        | no   |         | PK; identity user id (no FK)  |
| `erased_at` | timestamptz | no   | `now()` | when groups handled the event |

A request whose token subject is in this table is refused with `401`. Joins and group creation also check it inside
their transaction after taking the per-user advisory lock (`pg_advisory_xact_lock(hashtext('user:<id>'))`), which the
erasure handler takes too.

### 3.7a `user_consents`

Added in `0007`. Consent state mirrored from identity by `user.consent_withdrawn` / `user.consent_granted` (F8d).

| Column       | Type        | Null | Default | Notes                                                                        |
| ------------ | ----------- | ---- | ------- | ---------------------------------------------------------------------------- |
| `user_id`    | uuid        | no   |         | PK part; identity user id (no FK)                                            |
| `purpose`    | varchar(40) | no   |         | PK part; e.g. `group-booking-data-sharing`                                   |
| `granted`    | boolean     | no   |         | latest known state                                                           |
| `version`    | integer     | no   |         | identity's change counter; a change is applied only if its version is higher |
| `updated_at` | timestamptz | no   | `now()` |                                                                              |

No row means the consent given at registration still holds. Quote confirmations read it after the per-user advisory
lock, which the event handler also takes, so a confirmation and a withdrawal for the same user never interleave.

### 3.8 `outbox_events` and `processed_events`

`outbox_events`: same as identity (§2.4), `source = 'groups'`.

`processed_events` (migration `0002`, same definition in notifications):

| Column         | Type        | Null | Default | Notes                                                                         |
| -------------- | ----------- | ---- | ------- | ----------------------------------------------------------------------------- |
| `event_id`     | uuid        | no   |         | PK; inserted in the same transaction as the handler (exactly-once processing) |
| `type`         | varchar(80) | no   |         |                                                                               |
| `processed_at` | timestamptz | no   | `now()` |                                                                               |

Index: `processed_events_processed_at_idx (processed_at)` (migration `0006`; notifications `0001`) for the hourly purge
of rows older than `PROCESSED_EVENTS_RETENTION_DAYS` (default 35, §8).

### 3.9 ER diagram

```mermaid
erDiagram
    travel_groups ||--o{ group_members : "group_id (cascade)"
    travel_groups ||--o{ airline_quotes : "group_id (cascade)"
    travel_groups ||--o{ booking_requests : "group_id (cascade)"
    travel_groups ||--o{ group_status_history : "group_id (cascade)"
    group_members ||--o{ booking_requests : "member_id (cascade)"
    airline_quotes ||--o{ booking_requests : "quote_id (cascade)"
    travel_groups {
        uuid id PK
        varchar title
        varchar origin_code
        varchar destination_code
        date travel_date
        date return_date
        int min_group_size
        int target_size
        int seats_taken
        int member_count
        int estimated_individual_fare "paise"
        int target_group_fare "paise"
        timestamptz booking_deadline
        text status
        bool is_demo
        uuid created_by "identity user id, no FK"
        int version
    }
    group_members {
        uuid id PK
        uuid group_id FK
        uuid user_id "no FK"
        varchar display_name
        int seats
        bool share_name_with_group
        varchar contact_phone
        int max_acceptable_fare "paise"
        text status
        text quote_decision
    }
    airline_quotes {
        uuid id PK
        uuid group_id FK
        varchar airline
        int fare_per_seat "paise"
        timestamptz valid_until
        text status "one ACTIVE per group"
        uuid created_by "no FK"
    }
    booking_requests {
        uuid id PK
        uuid group_id FK
        uuid member_id FK
        uuid quote_id FK
        uuid user_id "no FK"
        int seats
        int total_payable "paise"
        text status
        text payment_status
        jsonb passenger_names
    }
    group_status_history {
        uuid id PK
        uuid group_id FK
        text from_status
        text to_status
        text note
        uuid changed_by
    }
    idempotency_keys {
        uuid user_id PK
        varchar key PK
        varchar route
        varchar request_hash
        int status_code
        jsonb response_body
    }
    outbox_events {
        uuid id PK
        varchar type
        jsonb payload
        timestamptz published_at
        timestamptz dead_at
    }
    processed_events {
        uuid event_id PK
        varchar type
        timestamptz processed_at
    }
    erased_users {
        uuid user_id PK
        timestamptz erased_at
    }
```

---

## 4. notifications

### 4.1 `notifications`

| Column       | Type        | Null | Default             | Notes                                                                       |
| ------------ | ----------- | ---- | ------------------- | --------------------------------------------------------------------------- |
| `id`         | uuid        | no   | `gen_random_uuid()` | PK                                                                          |
| `user_id`    | **text**    | no   |                     | recipient (identity user id, no FK)                                         |
| `type`       | varchar(40) | no   |                     | `WELCOME`, `GROUP_CREATED`, … (no CHECK)                                    |
| `title`      | text        | no   |                     | may contain the user's name (`WELCOME`)                                     |
| `body`       | text        | no   |                     |                                                                             |
| `link`       | text        | yes  |                     | web path                                                                    |
| `group_id`   | **text**    | yes  |                     | groups id (no FK)                                                           |
| `event_id`   | uuid        | no   |                     | source event                                                                |
| `read_at`    | timestamptz | yes  |                     | first read time kept                                                        |
| `created_at` | timestamptz | no   | `now()`             | set by code from the clock (ms precision) so keyset cursors compare exactly |

Indexes: PK; `notifications_user_created_idx (user_id, created_at DESC NULLS LAST)`; **unique**
`notifications_event_user_uq (event_id, user_id)` (one item per event and recipient, so redelivery is harmless).

> **Note:** `user_id` and `group_id` are `text` here but `uuid` in the other services. The schema comment explains this
> (`text` so a long but valid event field can never poison delivery), but it means type mismatches are not caught.

### 4.2 `processed_events`

Same as groups (§3.8).

### 4.3 ER diagram

```mermaid
erDiagram
    processed_events ||..o{ notifications : "event_id (logical, no FK)"
    notifications {
        uuid id PK
        text user_id "identity user id, no FK"
        varchar type
        text title
        text body
        text link
        text group_id "no FK"
        uuid event_id "unique with user_id"
        timestamptz read_at
        timestamptz created_at
    }
    processed_events {
        uuid event_id PK
        varchar type
        timestamptz processed_at
    }
```

---

## 5. Personal data inventory

| Service.table                | Column(s)                                                                        | Kind of data                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| identity.users               | `email`, `name`, `phone`, `phone_verified_at`, `home_city_code`, `password_hash` | direct identifiers, credential                                                          |
| identity.phone_verifications | `phone`, `code_hash`                                                             | number awaiting verification (deleted within about an hour of expiry)                   |
| identity.phone_send_counters | `key`                                                                            | pseudonymous (keyed hash of account id, number or IP); deleted after the 24 h window    |
| identity.consents            | `ip_hash`                                                                        | pseudonymous (keyed hash of IP)                                                         |
| identity.refresh_tokens      | `user_id`, `token_hash`                                                          | session data (hash only)                                                                |
| identity.outbox_events       | `payload` of `user.registered`                                                   | user **name** and id                                                                    |
| groups.group_members         | `display_name`, `contact_phone`, `max_acceptable_fare`, `user_id`                | name, phone, price preference                                                           |
| groups.booking_requests      | `passenger_names`, `user_id`                                                     | names as on government ID                                                               |
| groups.travel_groups         | `created_by`                                                                     | user id                                                                                 |
| groups.group_status_history  | `changed_by`, `note`                                                             | admin id, free text                                                                     |
| groups.erased_users          | `user_id`                                                                        | id of an erased user (no other data)                                                    |
| groups.idempotency_keys      | `user_id`, `response_body`                                                       | user id; response bodies (GroupDto/BookingRequestDto, which contain no names or phones) |
| groups.outbox_events         | `payload`                                                                        | user ids only (no names)                                                                |
| notifications.notifications  | `user_id`, `title`, `body`                                                       | `WELCOME` title contains the name                                                       |

---

## 6. Erasure (`DELETE /api/me` → `user.erased`)

| Step                                                                                                                                                                                                                                                                                                                                                                                                                      | Where                                                                                           | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                                                                                                                                                                                                                                                                                                                                                                                                                         | identity, one transaction (`account-service.ts` `erase`, `repositories/drizzle.ts` `anonymise`) | `users`: `name = 'Deleted user'`, `email = 'deleted+<id>@invalid'`, `phone`/`phone_verified_at`/`home_city_code = NULL`, `password_hash = '!erased'`, lockout reset, `erased_at = now`; the                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| pending `phone_verifications` row is deleted (the counters hold no personal data and expire within 24 h). All active `refresh_tokens` revoked (rows kept). All open `consents` get `withdrawn_at` (rows and `ip_hash` kept, as the trigger requires). The name in the user's earlier `outbox_events` payloads (`user.registered`, published or not) is replaced by `'Deleted user'`. `user.erased` written to the outbox. |
| 2                                                                                                                                                                                                                                                                                                                                                                                                                         | groups (`services/event-handlers.ts`), one transaction                                          | The user id is inserted into `erased_users` (later requests with a still-valid token get `401`). Every `ACTIVE` membership the user could leave goes through the same path as leave: `status = 'LEFT'`, seats released, `CONFIRMED` requests cancelled (commitments released), automatic status rule applied. A membership with ticketed seats (a `BOOKED` request, or a `BOOKING_CONFIRMED` group) stays `ACTIVE` so the seats are never resold. No event is emitted, and erased users are excluded from every later event's recipients. Every `group_members` row of the user: `display_name = 'Deleted user'`, `contact_phone = NULL`, `share_name_with_group = false`, `max_acceptable_fare = NULL`. `booking_requests.passenger_names = NULL` unless the request is `BOOKED` (kept as part of an airline contract; confirm the retention period with counsel). |
| 3                                                                                                                                                                                                                                                                                                                                                                                                                         | notifications (`notification-service.ts`)                                                       | `DELETE FROM notifications WHERE user_id = <id>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Erased users are excluded from the admin user list and stats, cannot log in or refresh, and get 401 on `/me`.

> **Note (gaps found while reading the code):**
>
> 1. Fixed 2026-12-12 (F8a): identity's outbox kept the user's **name** from `user.registered`; erasure now scrubs it,
>    and published outbox rows are purged after `OUTBOX_RETENTION_DAYS`.
> 2. Fixed 2026-12-12 (F8b/c): memberships are released (except ticketed seats), `max_acceptable_fare` is cleared,
>    erased users get 401 even with a still-valid token, and they are never event recipients again.
> 3. Events from identity and from groups travel through separate relays, so notifications can receive `user.erased`
>    before older group events that still name the user as recipient.

---

## 7. Migration workflow

1. Edit `services/<service>/src/db/schema.ts`.
2. Generate SQL: `npm run db:generate -w @ft/<service>` (runs `drizzle-kit generate` with `drizzle.config.ts`:
   dialect `postgresql`, schema `./src/db/schema.ts`, output `./drizzle`).
3. Review and **commit** the generated `drizzle/NNNN_*.sql`, `drizzle/meta/NNNN_snapshot.json` and
   `drizzle/meta/_journal.json`. Things Drizzle cannot express (triggers, functions) go in a hand-written SQL migration,
   as identity `0001_consents_append_only.sql` does.
4. **Applied on boot:** each service's `main.ts` calls `database.migrate(<service>/drizzle)` before it starts listening
   (groups can override the folder with `MIGRATIONS_DIR`). The drizzle-orm 0.45.4 migrator creates
   `drizzle.__drizzle_migrations`, then runs, in **one transaction**, every journal entry whose `when` timestamp is newer
   than the last applied one.

`CONTRIBUTING.md` requires backwards-compatible migrations (expand → migrate data → contract in a later release).

> **Note:** boot-time migration takes no advisory lock (neither the repo nor the drizzle migrator does), so several
> replicas starting at once can race. `docs/research/03-architecture-and-security.md` recommends applying migrations as a
> separate deploy step when there are several instances, which is not what `main.ts` does today. The migrator also
> compares by the journal `when` timestamp, so a migration generated on a branch with an older timestamp than one
> already applied would be skipped silently.

---

## 8. Retention, backup and point-in-time recovery

What the repository contains today:

- Published `outbox_events` rows are deleted by the running `OutboxRelay` (hourly) once they were published more than
  `retentionDays` ago (default 7; identity reads `OUTBOX_RETENTION_DAYS`, groups uses the default). Pending and
  dead-lettered rows are deleted `DEAD_LETTER_RETENTION_DAYS` (default 30) after they died, each run first logging a
  warning with the count, ids, types and attempts. `groups.idempotency_keys` rows are deleted after 48 h (hourly job).
  `processed_events` rows (groups, notifications) are deleted after `PROCESSED_EVENTS_RETENTION_DAYS` (default 35,
  hourly). That must stay longer than any redelivery: automatic retries end ~69 min after the first attempt, and an
  operator can re-send an event only while it is still in the producer's outbox (≤ 30 days as a dead letter, ≤ 7 days
  once published). Re-driving a dead letter after the consumers' dedupe rows are gone would apply it twice; consent
  events are safe even then (versioned).
- `docker-compose.yml` stores Postgres data in the `pgdata` volume. It has no backup configuration.
- No backup, WAL-archiving or PITR configuration exists in the repo. The only guidance is in
  `docs/research/03-architecture-and-security.md`: managed Postgres in an Indian region with continuous WAL archiving and
  PITR, targets RPO ≤ 5 min and RTO ≤ 1 h (marked there as design choices), and a quarterly restore drill with row-count
  checks.

Points to handle when restoring (they follow from the design above; they are not implemented procedures):

| Situation                                                            | Effect                                                                                               | What to do                                                                                                            |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Restore a **producer** (identity or groups) to an earlier point      | Events already delivered may be unpublished again and resent                                         | Safe: consumers dedupe by `processed_events.event_id`, and notifications also by `(event_id, user_id)`.               |
| Restore a **consumer** (groups or notifications) to an earlier point | Events delivered after the restore point are lost to it (the producer already marked them published) | Reset `published_at`/`dead_at` to `NULL` for those events in the producer's outbox so the relay resends them.         |
| Restore any database to before an erasure                            | Erased personal data comes back                                                                      | Re-apply erasures: replay `user.erased` events or re-run anonymisation for users with `identity.users.erased_at` set. |
| Restore one service but not the others                               | Cross-service references (user ids, group ids) may point to rows that do not exist                   | No foreign keys will catch this; restore all three to the same point where possible.                                  |
