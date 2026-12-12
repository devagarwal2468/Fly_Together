# FlyTogether India backend: adversarial security review

- Repository: `/home/autonomous-lab/flytogether_india`, branch `develop`, HEAD `3c25a8f`. The original repo was only read. Every exploit ran in a copy at `/tmp/claude-1000/s/496511323097/scratchpad/secreview`.
- Scope: `packages/{platform,contracts,domain}`, `services/{identity,groups,notifications,gateway}`, `docker-compose.yml`, `.github/workflows`, Dockerfiles. `apps/web` was not reviewed.
- Date: 2026-12-12.
- Labels: **CONFIRMED** means I reproduced it with a test (vitest + `app.inject`, PGlite). **PLAUSIBLE** means code-level reasoning only, with no reproduction.
- Limitation: there was no real PostgreSQL. PGlite runs on one connection, so true row-lock races could not be run. Every race finding below that depends on two concurrent DB transactions is marked PLAUSIBLE. The lockout race was reproducible because the gap it uses is in application code: argon2 runs in parallel threads, and the account state is read before hashing.

Repro test files (in the scratch copy):

| File                                                           | What it shows                         |
| -------------------------------------------------------------- | ------------------------------------- |
| `services/identity/test/integration/zz-secreview.test.ts`      | F1, F3, F8a, enumeration via register |
| `services/identity/test/integration/zz-secreview-logs.test.ts` | F4                                    |
| `services/gateway/test/integration/zz-secreview.test.ts`       | F2 and the path-variant checks        |
| `services/groups/test/integration/zz-secreview.test.ts`        | F5, F6, F8b, F8c, F9                  |
| `services/groups/test/integration/zz-secreview-spam.test.ts`   | F7                                    |
| `packages/platform/test/zz-secreview-jwt.test.ts`              | JWT forgery checks, F14               |

Run a file with: `npx vitest run --project integration <file> --silent=false --reporter=verbose`. For the JWT file use `--project unit`.

---

## Fix status (updated 2026-12-12, branch `develop`)

Each fix has a regression test; "partly" says what is still open. F9 was closed on branch
`fix/event-signatures-ed25519` (Ed25519 event signatures; tests: `packages/platform/test/{signing,event-keys}.test.ts`,
`packages/platform/test/integration/consumer.test.ts` "a service holding every public key cannot forge", the three
services' `test/unit/config.test.ts`, and the system test's two F9 cases). F8d, F9 (per-producer keys) and F15 were
done on branch `fix/events-hardening`; tests: `packages/platform/test/event-keys.test.ts`,
`packages/platform/test/integration/{consumer,retention}.test.ts`, `packages/platform/test/jobs.test.ts`,
`services/groups/test/integration/consent.test.ts`, `services/identity/test/unit/account-service.test.ts`,
`services/notifications/test/integration/{events,retention}.test.ts`, and the system test.

| ID  | Status | Where / what remains                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Fixed  | identity `login_throttle` (per email+IP and per email), counted with one atomic upsert per attempt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| F2  | Fixed  | gateway refuses `TRUST_PROXY=true` in production; web BFF forwards one validated client IP (`WEB_TRUSTED_PROXY_HOPS`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| F3  | Fixed  | generic `429 TOO_MANY_ATTEMPTS`, keyed by email+IP so others cannot lock an account                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| F4  | Fixed  | error serializer strips SQL parameters                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| F5  | Fixed  | `BOOKING_LOCKED` on member changes to BOOKED requests or BOOKING_CONFIRMED groups                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| F6  | Partly | seat caps per member/share/open groups; phone OTP required to create/join (one verified number per active account, `pv` claim); **refundable deposit still open** (needs a real payment gateway); **no real SMS provider yet** (DLT-registered adapter needed before launch)                                                                                                                                                                                                                                                                                                                                      |
| F7  | Fixed  | 24 h rejoin cooldown; only the first MIN_REACHED notifies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| F8  | Fixed  | a–c: outbox scrub, seats released except ticketed ones, erased users 401 and never recipients; d (branch `fix/events-hardening`): withdrawing data-sharing consent emits a versioned `user.consent_withdrawn`, groups refuses confirmations (`422 CONSENT_REQUIRED`), cancels unbooked ones and drops their names; re-granting re-enables. Applied asynchronously (normally < 1 s)                                                                                                                                                                                                                                |
| F9  | Fixed  | Ed25519 event signatures: each producer holds only its own private key, consumers only producers' public keys (a private key listed as a verify key is refused), so a compromised consumer cannot sign anything another consumer accepts (no more forged `user.erased` from notifications into groups); verify with the key of the claimed `source`; production refuses missing, malformed, placeholder or shared keys; 2 keys per source for rotation. identity's IP-hash/throttle keys use their own `IDENTITY_HASH_SECRET`. Not covered (by design): a compromised producer can still sign its own event types |
| F10 | Fixed  | deploys build the CI-tested SHA; actions SHA-pinned; production tag must be on `main` (workflows never run yet)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F11 | Fixed  | lock order user → group → member → booking (verified by call-order test; real-Postgres race only in CI)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| F12 | Fixed  | one Postgres role per service database (`infra/postgres/init-databases.sh`, not run locally: no Docker access)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| F13 | Fixed  | gateway readiness result cached 2 s and coalesced                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| F14 | Fixed  | verifier requires `exp`, `iat`, `sub`, `iss`, `aud`; `role` is schema-checked                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| F15 | Fixed  | idempotency keys (48 h), published outbox rows (7 days), dead letters (30 days, logged before deletion) and `processed_events` (35 days, longer than any redelivery window) are purged hourly                                                                                                                                                                                                                                                                                                                                                                                                                     |

## Ranked findings

| #   | Sev                               | Status                                                  | Title                                                                                                                                                                        |
| --- | --------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | **High** (with F2) / Medium alone | CONFIRMED                                               | Concurrent requests bypass the login lockout. Every guess is checked, and a correct guess logs in while the account is "locked".                                             |
| F2  | Medium                            | CONFIRMED                                               | Gateway per-IP rate limits: `TRUST_PROXY=true` lets a client spoof `X-Forwarded-For`. `false` behind a proxy or BFF puts every user in one bucket.                           |
| F3  | Medium                            | CONFIRMED                                               | The lockout shows which emails are registered and lets anyone lock any account (including admins)                                                                            |
| F4  | Medium                            | CONFIRMED                                               | Any unexpected DB error logs email, name, phone and the argon2 hash (`DrizzleQueryError` message carries the query params)                                                   |
| F5  | Medium                            | CONFIRMED                                               | A member can overwrite an admin-`BOOKED` booking request with REJECT or CONFIRM, or leave while BOOKED, which bypasses `REFUND_POLICY_OFFLINE` and leaves seats inconsistent |
| F6  | Medium                            | CONFIRMED                                               | Seat squatting: unverified accounts hold up to 9 seats each with no names, so real travellers get `GROUP_FULL`                                                               |
| F7  | Medium                            | CONFIRMED                                               | Joining and leaving in a loop flips the group status and sends a notification to every member each time; DB rows grow without limit                                          |
| F8  | Medium (DPDP)                     | CONFIRMED (a–c), PLAUSIBLE (d)                          | Erasure gaps: name kept in identity outbox; erased member stays ACTIVE and is booked with no names; a live token re-creates PII; consent withdrawal does nothing downstream  |
| F9  | Low–Medium                        | CONFIRMED (source ignored) / PLAUSIBLE (example secret) | One shared HMAC secret for every producer and consumer, consumers ignore `source`, and the `.env.example` secret is accepted in production                                   |
| F10 | Medium                            | PLAUSIBLE                                               | Deploy workflows build the default-branch HEAD, not the commit CI tested; actions are not SHA-pinned while holding `packages: write`                                         |
| F11 | Low                               | PLAUSIBLE                                               | Booking cancel and admin booking update use a booking row read before the group lock is taken (race)                                                                         |
| F12 | Low                               | PLAUSIBLE                                               | Compose uses one Postgres superuser for all three "per-service" databases                                                                                                    |
| F13 | Low                               | PLAUSIBLE                                               | `/health/*` is exempt from rate limiting, and gateway `/health/ready` sends 3 upstream requests per call                                                                     |
| F14 | Low (hardening)                   | CONFIRMED                                               | The access-token verifier accepts tokens with no `exp` (only matters if the signing key is misused)                                                                          |
| F15 | Low                               | PLAUSIBLE                                               | `idempotency_keys` and `outbox_events` are never purged (storage growth, retention)                                                                                          |

---

### F1: Login lockout bypassed by concurrency (CONFIRMED)

- **Where:** `services/identity/src/services/auth-service.ts:102-117`, `157-165`; `services/identity/src/repositories/drizzle.ts:42-55`.
- **Root cause:** check-then-act.
  - `login()` reads the user row (`findByEmail`), then `verifyPassword` checks the _stale_ `user.lockedUntil`, runs argon2, and only then records the failure.
  - Every request already in flight passes the lock check.
  - On top of that, `recordFailedLogin` resets the counter to 0 when it sets the lock. Once a burst crosses the threshold, the remaining failures start a new cycle.
- **Repro:** 40 concurrent logins against one account, 39 wrong and 1 correct.

  ```
  BURST: requests 40 argon2 verifies of the real hash 40 final status of correct guess 200 429s 35
  ```

  All 40 guesses were checked against the real hash. The 39 wrong ones answered `429 ACCOUNT_LOCKED`, but the correct one answered **200 with tokens**. The attacker learns the password and gets a session while the account is supposedly locked.

- **Exploit:** each gateway IP gets 10 login requests per minute. Without this bug the account lockout would cap a targeted attacker at 5 guesses per 15 minutes per _account_ no matter how many IPs they use. With it, the attacker gets 10 × (number of IPs) guesses per minute. With F2 (`TRUST_PROXY=true`) the per-IP limit also goes away, so one host has no limit at all.
- **Fix:**
  - Enforce the lock atomically before hashing. One option: `UPDATE users SET failed_login_count = failed_login_count + 1 WHERE id = $1 AND (locked_until IS NULL OR locked_until < now()) RETURNING failed_login_count`, which reserves an attempt. Refuse when nothing comes back or the count is over the limit. Reset only on success.
  - Alternatively, lock the row `FOR UPDATE` around the check and the hash.
  - Re-check `locked_until` after a successful verify, before issuing tokens.
  - Don't reset the counter to 0 when the lock is set. Let it decay with time instead.

### F2: Gateway rate limits are either spoofable or shared by everyone (CONFIRMED)

- **Where:** `services/gateway/src/config.ts:96-111`, `src/app.ts:31-62`, `README.md:55` and `:75`.
- **Repro** (gateway with `AUTH_RATE_LIMIT_MAX=3`):

  ```
  TRUST_PROXY=true spoofed codes 200 ×20     (XFF "1.2.3.<i>, <real client>" from the LB at 10.0.0.2)
  TRUST_PROXY=true honest codes  200,200,200,429,429,429
  BFF shared codes (TRUST_PROXY=false, 5 different users via one BFF IP) 200,200,200,429,429
  ```

- **Exploit, `TRUST_PROXY=true`:** proxy-addr then trusts every hop, so `req.ip` becomes the _left-most_ XFF value, which the client controls. Load balancers _append_ to XFF, so this holds even when "only the LB can reach the gateway", which is what the README claims is safe. Changing the XFF value on each request removes both the 300/min and the 10/min auth limits. That enables unlimited credential stuffing and F1 brute force. The spoofed hops are also forwarded to identity, so with identity's `TRUST_PROXY=true` the consent `ipHash` is attacker-chosen.
- **Exploit, `TRUST_PROXY=false` (the compose default) behind the web BFF or an LB:** every user shares the proxy's IP. A single attacker sending 10 `/api/auth/login` requests a minute locks out sign-in for the whole site. The API docs mention the shared bucket, but nothing prevents that deployment.
- **Fix:**
  - Accept only an explicit list of trusted proxy CIDRs in production, and refuse `true` there in config validation.
  - Document that the LB's subnet must be the trusted entry.
  - For the BFF, have it forward the client IP and make the BFF's address the only trusted proxy.
  - Add per-account (email-keyed) limits on `/auth/login` in identity, so protection doesn't depend on IP keying.

### F3: Lockout reveals registered emails and enables targeted account lockout (CONFIRMED)

- **Where:** `auth-service.ts:104` and `:115`, versus `:159-161`.
- **Repro:**

  ```
  existing email codes 401,401,401,401,429,429 | unknown email codes 401,401,401,401,401,401
  victim correct-password login after attacker lockout: 429 ACCOUNT_LOCKED
  ```

- **Exploit:**
  - Five wrong passwords tell an attacker whether an email has an account: real accounts answer 429 `ACCOUNT_LOCKED`, unknown ones keep answering 401. The locked path also skips argon2, so it responds faster.
  - Five requests every 15 minutes keep any chosen user locked out, including the bootstrap admin. That is a denial of service for the operator during the demo.
  - (`/auth/register` also returns `409 EMAIL_TAKEN`, a weaker enumeration route because it is rate-limited and creates an account on misses.)
- **Fix:**
  - Return the same 401 `INVALID_CREDENTIALS` body for locked, unknown and wrong-password cases, and run the dummy hash on the locked path.
  - Use progressive delays or per-IP-and-account throttling instead of a hard lock that blocks the correct password.
  - Consider an emailed unlock link.

### F4: PII and password hashes in error logs (CONFIRMED)

- **Where:** `packages/platform/src/http.ts:107` (`req.log.error({ err }, 'unhandled error')`), `packages/platform/src/logger.ts:6-18`, `outbox.ts:105`. The cause is drizzle-orm 0.45's `DrizzleQueryError`, whose message is `Failed query: ... params: <values>`.
- **Repro:** I forced one unexpected constraint failure on the users insert (this stands in for a failover, deadlock, new constraint, etc.). The resulting log line:

  ```
  "err":{"type":"DrizzleQueryError","message":"Failed query: insert into \"users\" ... params: priya.private@example.com,Priya Secretname,+919811122233,$argon2id$v=19$m=19456,t=2,p=1$fUT1...
  ```

  The redact paths (`*.password`, `*.phone`, …) do not match text inside `err.message` or `err.params`.

- **Exploit:**
  - Any DB error on register, profile update, join (`contact_phone`), quote-response (passenger names as on government ID) or outbox relay ticks (event payloads) writes PII and credential hashes to log storage. Log storage usually has wider access and longer retention than the database.
  - Under DPDP this is a personal-data leak.
- **Fix:**
  - In the global error handler and the relay, log a sanitised error: `{ type, code, constraint, table }` for DB errors and drop `message`, `params` and `query`.
  - Or register a custom pino `err` serializer that strips `params` and truncates `message` at `\nparams:`.
  - Add `*.params` and `err.params` to the redact paths as defence in depth.

### F5: Booking state machine bypass by the member (CONFIRMED)

- **Where:**
  - `services/groups/src/services/quote.service.ts:303-333`: `respond()` replaces any existing request for (member, quote) regardless of its status. Only the _group_ status `BOOKING_CONFIRMED` is locked.
  - `membership.service.ts:121-125` with `repositories/drizzle.ts:262-267`: `leave()` cancels only `CONFIRMED` requests.
  - `booking.service.ts:402` is the guard that should apply.
- **Repro:**

  ```
  cancel BOOKED via /cancel: 422 REFUND_POLICY_OFFLINE         (intended guard)
  REJECT after BOOKED: 200 DECLINED true                       (same booking id, BOOKED -> DECLINED)
  admin re-BOOK a DECLINED request: 422 INVALID_TRANSITION     (admin cannot undo it)
  leave with BOOKED request: 200 seatsTaken now 1
  booking after leave: BOOKED passengerNames [ 'Asha Rawat', 'Asha Rawat B' ]
  ```

- **Exploit:**
  - After the operator marks a traveller's request `BOOKED` (seats bought from the airline) while the group is still in `QUOTE_RECEIVED` or `PASSENGER_CONFIRMATION`, the traveller sends `{"decision":"REJECT"}`. That flips it to DECLINED, which the admin cannot reverse, and avoids the offline refund policy.
  - Sending `CONFIRM` instead rewrites the government-ID passenger names on an already-booked request.
  - Alternatively, `POST /groups/:id/leave` releases the seats while the BOOKED request stays, so seat accounting no longer matches airline bookings. If the admin moves the group back to `REQUESTING_QUOTES`, those seats can be sold again.
- **Fix:**
  - In `respond()`, refuse when `existing.status` is `BOOKED` (or anything other than CONFIRMED, DECLINED or CANCELLED).
  - In `leave()`, refuse (`BOOKING_LOCKED`) when the member has a BOOKED request.
  - Make status writes conditional: `UPDATE ... WHERE id = $1 AND status = $expected`.

### F6: Seat squatting with throwaway accounts (CONFIRMED)

- **Where:** `membership.service.ts:45-105`, `group.service.ts:346-451`, `contracts/src/groups.ts:221-225`. Registration has no email or phone verification (`identity/auth-service.ts:122`).
- **Repro** (target 8): one account joins with 7 seats, and the next real traveller gets `422 GROUP_FULL`. With the defaults (target 40, max 9 per member), 5 free accounts fill any group. Group creation can likewise take every route and date (it blocks duplicates only on the exact route and date) and fill `featured`.
- **Exploit:** a competitor or troll blocks real demand on chosen routes at no cost. Squatters are dropped only at `BOOKING_CONFIRMED`, after the airline quote was negotiated for an inflated headcount.
- **Fix:**
  - Require a verified email or phone before join and create.
  - Cap seats per account per group at a small number until passenger names are provided.
  - Expire unconfirmed holds.
  - Limit active groups and memberships per account.
  - Count held seats as provisional in the operator's UI.

### F7: Join/leave status flapping spams every member; tables grow without limit (CONFIRMED)

- **Where:** `workflow.ts:484-505` (`applyHeadcountRule` emits `group.status_changed` to all active members on every GATHERING⇄MIN_REACHED crossing), `membership.service.ts`. Each join inserts a new `group_members` row.
- **Repro:** a group sitting exactly at its minimum, with the attacker as the deciding member, 20 join/leave loops.

  ```
  events: status_changed 44, member_joined 23, member_left 22; status_changed delivered to creator 44; member rows 23
  ```

- **Exploit:**
  - With 300 requests per minute per IP (unlimited with F2), one account sends about 150 "minimum reached / operator will request quotes" notifications a minute to every member, and adds rows to `group_members`, `group_status_history`, `outbox_events` and `notifications` without limit.
  - Once the email and SMS adapters are real, this becomes cost amplification (SMS pumping).
- **Fix:**
  - Rate-limit join and leave per user per group, for example a cool-down after leaving.
  - Debounce automatic status notifications (one per group per N minutes), or only notify on the upward crossing.
  - Reuse the member row on re-join instead of inserting a new one.

### F8: DPDP erasure and consent gaps

**a) Identity outbox keeps the name forever (CONFIRMED).**

- `user.registered` payloads (`{userId, name}`) stay in `outbox_events` after `DELETE /me`. Published rows are never deleted (`packages/platform/src/outbox.ts`, `identity/services/account-service.ts:286-296`).
- Repro output: `outbox rows for erased user: [{"type":"user.registered","payload":{"name":"Kavya Unique-Surname",...}}, {"type":"user.erased",...}]`.
- Fix: in the erasure transaction, delete or redact the user's outbox payloads. Also purge published events after N days (see F15).

**b) Erased member stays ACTIVE and gets "booked" with no names (CONFIRMED).**

- `groups/services/event-handlers.ts:186-209` anonymises the name and phone, and nulls `passengerNames` on non-BOOKED requests. The membership stays ACTIVE, the request stays CONFIRMED, and `confirmBooking` then marks it BOOKED.
- Repro output: `passengers: [{"n":"Deleted user","st":"ACTIVE","names":null}, ...]` after `BOOKING_CONFIRMED`.
- The erased user is also still in `recipients()`, so notifications keeps creating inbox rows for them after it deleted their inbox.
- Fix: on `user.erased`:
  - before the booking is confirmed: mark the member LEFT or DROPPED, cancel their requests and release their seats;
  - after it: keep only what the legal-retention basis needs.

**c) A still-valid access token re-creates PII after erasure (CONFIRMED).**

- Groups never checks for erasure. After `user.erased` was processed, a join with the same token stored `displayName: "Meera Erased-Surname"` and `contactPhone: "+919876501234"`, and co-travellers saw `Meera E.`.
- Access tokens stay valid for up to 15 minutes, and requests already in flight race the event.
- Fix: keep a small `erased_users` table in groups (fed by the event) and reject actors in it. Or revoke by keeping access-token TTL short and having the gateway check a deny list.

**d) Withdrawing `group-booking-data-sharing` consent has no effect (PLAUSIBLE).**

- `withdrawConsent` (`account-service.ts:268-284`) only stamps the consent row. No event is emitted, and groups and notifications never read consent. Contact phone and passenger names keep being shared with operators and airlines.
- Fix: emit `user.consent_withdrawn`. Groups should stop collecting and sharing the data, or refuse join and confirm without the consent.

### F9: Event authentication is one shared symmetric secret; the documented example secret works in production

- **Source ignored (CONFIRMED):** a `user.erased` with `source: "notifications"` was accepted by groups and anonymised the member (`forged-source erase: 200 Deleted user`). `consumer.ts` never checks the producer, and every service holds the same `EVENT_SIGNING_SECRET`. Compromising the lowest-value service (notifications) therefore lets an attacker forge `user.erased` for any user into groups, and any `recipientUserIds` and text into notifications.
- **Example secret accepted (PLAUSIBLE):**
  - Identity rejects only its own dev default (`identity/src/config.ts:57`); groups and notifications only enforce a length of 32 or more.
  - `.env.example` ships `EVENT_SIGNING_SECRET=change-me-to-a-long-random-string-of-48-chars` (45 chars). The compose header tells users `cp .env.example .env && docker compose up`, which runs with `NODE_ENV=production` and a public secret.
  - The same secret is also the HKDF input for consent IP hashes (`identity/main.ts:223`), so those become reversible too.
- **Fix:**
  - Use per-producer keys, with consumers holding a map of source to key and an allow-list of the event types each source may send. Asymmetric signatures (Ed25519) are an option.
  - Bind the destination into the signed string.
  - Refuse secrets equal to any value committed in the repo, and use a separate key for IP hashing.

### F10: CI/CD integrity (PLAUSIBLE)

- **Wrong commit deployed:**
  - `.github/workflows/deploy-development.yml` and `deploy-staging.yml` are triggered by `workflow_run`. In that context `GITHUB_SHA` and `GITHUB_REF` point at the **default branch's latest commit**. `_deploy.yml:23` runs `actions/checkout@v4` with no `ref:`, so the image built and tagged `:${{ github.sha }}` is the default-branch HEAD, not `github.event.workflow_run.head_sha`.
  - Effect: the "development" environment gets `main` (if main is the default branch), and staging can get commits pushed after the run CI passed. The "only deploy commits whose CI run passed" gate does not hold.
  - Fix: `with: ref: ${{ github.event.workflow_run.head_sha }}`, and tag with that SHA.
- **Unpinned actions:**
  - Third-party actions (`docker/setup-buildx-action@v3`, `docker/login-action@v3`, `docker/build-push-action@v6`) and first-party ones are pinned by tag, not SHA, in jobs with `packages: write`, `secrets: inherit` and environment secrets.
  - Pin to full SHAs and pass only the secrets each job needs.
- **Production tags:** `deploy-production.yml` deploys any `v*.*.*` tag from any branch ("from main" is not enforced). Rely on a required reviewer on the environment, plus a tag-protection rule or a check that the tag is on main.

### F11: Booking row read before the group lock (PLAUSIBLE)

- **Where:** `booking.service.ts:399-412` (`cancel`) and `:423-437` (`adminUpdate`). Both call `bookings.findById` before `groups.findByIdForUpdate` and then write with an unconditional `setStatus`.
- **Race:** the user's `/bookings/:id/cancel` reads CONFIRMED, then the admin's PATCH to BOOKED commits, then the user's transaction takes the lock and writes CANCELLED over BOOKED. That bypasses `REFUND_POLICY_OFFLINE`, the same effect as F5.
- **Fix:** lock first and re-read inside the lock, or use `UPDATE ... WHERE status = 'CONFIRMED'`. Couldn't run on PGlite (single connection).

### F12: One Postgres superuser for all services (PLAUSIBLE)

- `docker-compose.yml:37`, `:50`, `:63` give every service `postgres://${POSTGRES_USER}:…`, the container superuser. `infra/postgres/init-databases.sh` creates databases, not roles.
- "Database per service" is therefore not an isolation boundary: any service RCE or credential leak reaches identity's `users` and `refresh_tokens`.
- Fix: one role per service that owns only its own database, a separate migration role, and no superuser at runtime.

### F13: Unthrottled health fan-out (PLAUSIBLE, low)

- `gateway/src/app.ts:25` and `:60` exempt every `/health/*` URL from rate limiting. `/health/ready` sends 3 upstream fetches (2 s timeout each) per call, so an unauthenticated client gets unlimited 3× amplification.
- Fix: rate-limit or cache readiness for about 1 s, and expose readiness only to the orchestrator's network.

### F14: Verifier does not require `exp` (CONFIRMED, hardening)

- `packages/platform/src/tokens.ts:61-89`. A token signed with the real key but without `exp` is accepted ("no exp": ACCEPTED). `typ` is also accepted as `application/at+jwt`, which is fine.
- It is only exploitable if the key signs something else, but the fix is one line: `requiredClaims: ['exp','iat','sub']`, `maxTokenAge: '15m'`.

### F15: Never-purged tables (PLAUSIBLE, low)

- `idempotency_keys` (one row per unique key, with the response body) and published `outbox_events` rows are never cleaned up. That means storage grows without limit and personal data is retained longer than needed (see F8a).
- Fix: add TTL jobs, for example 24 h for idempotency keys and 7–30 days for published events.

---

## Checked and found sound

- **JWT verification:**
  - Algorithm pinned to EdDSA.
  - Rejected in tests: `alg: none`, HS256 signed with the public-key bytes (alg confusion), `typ: JWT` or missing `typ`, wrong `aud`, unknown role (rejected by zod).
  - 5 s clock tolerance.
  - The JWKS client is jose's remote set, with a 30 s cooldown on unknown `kid`.
  - Production requires a PEM. The dev key is written `0600` in a `0700` directory with `wx` (no overwrite race).
- **Refresh rotation and reuse detection:** stored as SHA-256 hashes; conditional `revokeIfActive` plus revocation of the whole family. Under READ COMMITTED the losing concurrent refresh blocks on the row lock, then revokes the family including the winner's new token. Erasure revokes all of the user's tokens.
- **Seat accounting:**
  - `takeSeats` is one conditional UPDATE (capacity, status and deadline), backed by the DB check `seats_taken <= target_size`.
  - `leave`, `respond`, `addQuote` and `changeStatus` all take `SELECT … FOR UPDATE` on the group, so quote replacement, confirmations, status changes, leaves and joins serialise.
  - Partial unique indexes enforce one active membership per user and one active quote per group.
- **Object-level authorization (IDOR):**
  - Booking cancel checks the owner (404 otherwise).
  - Notifications read and mark-read are scoped by `user_id` in SQL.
  - `/me*` always uses the token's `sub`.
  - Quote-response requires active membership.
  - The members list is gated (count only for non-members).
  - The admin passenger manifest is admin-only.
- **Function-level authorization:** admin routes in groups (encapsulated plugin: `requireAuth` hook plus per-route `requirePermission`), identity (`users:view`) and the gateway overview (`analytics:view`).
- **Mass assignment:** zod objects strip unknown keys, and every update builds an explicit patch (`updateProfile`, `updateGroup`). `role`, `status` and `isDemo` cannot be set by users.
- **SQL injection:** all raw `sql\`\``use bound parameters (stats, cursors, advisory lock,`IN` lists).
- **Gateway:**
  - Fixed route table; `/internal/*` cannot be reached.
  - A guard blocks encoded dots, slashes and backslashes, NUL, and dot segments.
  - None of the tested path variants (`/login/`, `//login`, `;x`, case, `%20`, `%6c`) bypass the auth rate limit _and_ reach identity's login. Fastify returns 404 for each, or find-my-way decodes the path to the rate-limited route.
  - Request headers are an allow-list; `content-length` is recomputed by reply-from before the rewrite; `Host` is set to the upstream.
  - Upstream URLs come only from config (no SSRF), and there are no redirects (no open redirect).
- **HMAC events:** `timingSafeEqual`, a 5-minute window, raw-body verification, and dedupe by event id in the same transaction as the handler. Replays are harmless apart from F9.
- **Idempotency:** scoped per user, with the route included in the request hash (cross-route reuse gives 422), in-progress and stale handling, and keys released on failure.
- **DoS bounds:** every list endpoint caps its limit (100, 50, 200 or 24), there is a 64 KB body limit, passwords are capped at 128 characters, and the regexes are linear. Argon2 runs in the libuv pool, so memory stays bounded.
- **Error responses:** no stack traces or DB messages are returned (500 gives a generic body). Only the logs leak (F4).
- **Co-traveller privacy:** names are shown only on opt-in ("Asha R."), phone numbers are admin-only, and notifications never carry another member's name.
- **Dockerfiles:** `npm ci`, multi-stage builds, runtime as `USER node`, no sources or dev tooling in the runtime image, and `NODE_ENV=production` baked in (so the dev defaults are not reached).
- **CI:** top-level `permissions:` blocks, `npm ci`, CodeQL `security-extended`, and `npm audit` (apart from F10).

## Smaller notes (not findings)

- `.env.example`'s `ADMIN_PASSWORD=change-me-admin-password` contains `admin`, the local part of `ADMIN_EMAIL`. `ensureAdmin` rejects it, so identity exits on boot with the example values. This is a functional bug, but it does force a new password.
- Erased users get their email freed (`deleted+<id>@invalid`), so the same email can register again. That looks intended.
- `@node-rs/argon2` runs in the libuv pool (default 4 threads). Under load, logins queue rather than exhausting memory. Consider raising `UV_THREADPOOL_SIZE` deliberately.
