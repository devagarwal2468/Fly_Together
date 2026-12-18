# FlyTogether India: progress checklist

Last updated: 2026-12-18. Branch `develop`, merged to `main` for the first public push. Remote:
`git@github.com:devagarwal2468/Fly_Together.git` (public).

Read this first, then `README.md` → `docs/ARCHITECTURE.md` → `docs/TESTING_GUIDE.md` → `docs/security/`.

"Verified" below means the command was run on the development machine on 2026-12-12 and the result was read.

## Results page redesign (2026-12-18, branch `feat/layovers`, local only, not pushed)

Owner: "iska ui acha nahi hai, skyscanner jaisa banao, ek ek cheez". We studied the common pattern
of big flight sites (light page, white cards, price panel with a button). We did not copy any
site's design, logos or assets.

- Results area on a light navy background; cards are white with a soft shadow instead of borders.
- Every flight card has a price panel on the right (bottom on phones): the price, "per person", a
  "Lowest" badge, and a Select button (Details when there is no price). Opening a card turns the
  button into Hide.
- Stops: a red dot on the line and "1 stop" in red, with the wait under it. Arrival end marked.
- Airline marks are tinted per airline (our own palette, not logos or exact brand colours).
- Opened card: grey detail panel, the layover blocks, and two actions: "Fly together on this
  flight" (opens /groups/new with route and date) and "Check fare on Google Flights" (new tab).
- Removed the three summary tiles (they repeated the sort tabs). One price-insight line instead:
  "Prices are typical for this day. Usually ₹9,400–12,500." International view keeps its tiles.
- Filters sit in a white card (17rem column, scrolls on its own when tall).
- Phone: smaller heading; first flight card at ~737 px from the top (was ~810).
- No price: "No price / Not found on Google". We do not say "not on sale" because we can't know that.
- Checks: web unit tests 262 pass; typecheck, lint and prettier OK; `next build` OK.
  - Screenshots at 1440 and 390: no overflow, 0 console errors.
  - E2E not run (it spends SerpApi; no E2E selector uses the removed tiles).

## Layovers in the flight list (2026-12-18, branch `feat/layovers`, local only, not pushed)

Owner asked (Hinglish): Dehradun to Hyderabad via Delhi; show the layover for every flight, and which
one takes least time.

- Already there before today: connecting journeys (RAPTOR search), total time per row, the Fastest
  tab, and the wait shown only inside the opened row.
- Added:
  - Every connecting row in the list shows the wait under the stop ("1 stop · DEL / 1h 30m wait").
  - Waits under 1 h are marked short and waits over 6 h long (orange).
  - The opened row shows a layover block: "1h 30m layover in Delhi (DEL)", plus what to do there
    (same airline, change of airline with separate tickets, or same flight continuing).
  - A breakdown line: "4h 35m in all: 3h 05m flying, 1h 30m waiting".
  - Layover filter (Up to 2h / Up to 4h / Any; URL `lay=120|240`). Direct flights always show.
  - Google-only offers get their wait worked out from the leg times.
- Verified 18 Dec: DED→HYD 28 Dec gives 7 timetable journeys: 1 direct (6E 423, 11:30–13:55,
  7 a week in the DGCA Winter 2026 timetable) and 6 one-stop (via DEL, DXN or JAI; waits
  1h 30m–2h 35m).
  - Web unit tests 262 pass (4 new); typecheck, prettier and lint OK; `next build` OK.
  - Screenshots at 1440 and 390: no overflow, 0 console errors.
  - E2E not run (it spends SerpApi searches).
- Note for owner: the search keeps at least 75 min for a change on the same airline and 3 h between
  airlines. These are our own safety margins, not airline rules. A 40 min Delhi connection is not
  offered from the timetable; Google's live offers may show shorter ones.

## Status 2026-12-17 (after power cut 16 Dec ~22:17 IST, PC back 09:29)

- Verified: `main` = `2f012dc` = `origin/main`, `develop` = `002814c`; working tree clean; no null bytes in any file
  changed since 16 Dec; fare cache `services/flights/.data/fare-cache.json` is valid JSON (git-ignored).
- GitHub CI on `2f012dc` (16 Dec): CI and CodeQL success (verified via the public Actions API).
- Dev server was down after the reboot; restarted `npm run dev`: web 200, gateway ready 200, explore Bihar from Delhi
  returns Patna, Gaya, Darbhanga, Purnia; month-calendar search page 200; no error-level log lines (verified).
- Waiting on the owner: deploy A (Vercel + Render + Neon, recommended) or B; next feature (nearby airports, price
  alerts or multi-city).

## Status 2026-12-15 (session reopened)

- Verified: `develop` = `ab1d2d0`, in sync with `origin/develop`; local and `origin/main` = `1b0918a` (merge of the
  free-demo deployment work). Working tree clean before this note.
- Verified at session start: nothing was running locally (`localhost:3000` and gateway `:4000` refused; no listeners on
  3000/4000–4003). Later the owner asked to see it: `npm run dev` restarted, web 200, gateway ready 200, 6 featured
  groups served (verified).
- Deploy (Vercel + Render + Neon): prepared and CI-tested (see §4), **not deployed**, no public link exists.
- Waiting on the owner: (a) choose A = Vercel + Render (recommended, always on) or B = Vercel only with the
  backend tunnelled from this PC; (b) run `/mcp` in Claude Code and log in to "claude.ai Vercel" (and
  "claude.ai Render" for A). The database URL is pasted by the owner in the Render dashboard, never in chat.

## Flight search work (2026-12-15, branch `feat/flight-search`, pushed 2026-12-16 on owner's request)

Pushed: `origin/feat/flight-search` = `df1e982` (verified with `git ls-remote`, 16 Dec). Then merged on owner's request
(16 Dec): `develop` fast-forwarded, `main` merge `0e23066`, both pushed. CI on `0e23066`: every job green except
End-to-end (CI logs need a GitHub login, so the cause is inferred: the same spec failed locally on Firefox,
which had not been run before: the home page's new "Flying from" picker also matched the E2E locator `combobox "From"`. Fixed with exact names; firefox + chrome + mobile-chrome 18/18
locally (one sign-up rate-limit rerun). WebKit cannot run on this PC (missing system libraries). Before the push, the commits were checked for secrets
(`.env` and `.data/` git-ignored; `.env.example` has only empty placeholders; no key-shaped strings in the diff).

Owner asked: all airports (India + world), how many flights between two cities, connections when there is
no direct flight (shortest / timing / price), and a calm minimal redesign with better photos. Owner chose
**real data only** (no invented flights or prices), white + soft blue, very small home page.

| Step                                                                                                                                                                                                               | State                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Airports: OurAirports (public domain) → 4,150 airports, 131 in India; Goa/Mumbai/Delhi NCR + 20 world metros                                                                                                       | Done, tested (verified)                                                                                                |
| DGCA Winter Schedule 2026 (9 airline PDFs, published 22 Oct 2026): parser 13,642 rows, 0 unreadable → 8,739 legs; 395 departures dropped (DGCA lists no arrival for them)                                          | Done, tested (verified)                                                                                                |
| Cross-check: Goa→Hyderabad 36 (GOI) + 42 (GOX) a week, same as an independent text count                                                                                                                           | Verified                                                                                                               |
| Connection search (round-based, after RAPTOR; Pareto bags; connection times 0/75/180 min; self-transfer flag; detour limit; 24 h journey cap)                                                                      | Done; equals brute force on 300 random networks (9,000 pairs) (verified)                                               |
| Flights service + gateway routes `/api/airports/*`, `/api/flights/*`; dev, Render launcher, Dockerfile, compose, CI                                                                                                | Done; full suite 1,170 passed (verified); Docker images not built locally (no Docker)                                  |
| Prices: live from Google Flights via SerpApi (owner key in git-ignored `.env`, only the flights service gets it); cache 6 h per route+date, 25/day limit, 10-search reserve read from the free SerpApi account API | Done, verified live 15 Dec: GOI,GOX→HYD from ₹4,054 (typical ₹2,850–5,700); DEL→LHR from ₹27,176; key absent from logs |
| Commit `af3c308` on local `feat/flight-search` (not pushed)                                                                                                                                                        | Verified (git log)                                                                                                     |
| UI sample: white + soft blue theme (orange accent → blue, softer navy, blue logo, light footer)                                                                                                                    | Done (verified by screenshots, desktop 1440 + phone 390)                                                               |
| UI sample: minimal home (hero + search, one "groups forming now" line, 8 popular-route photo cards, 3 steps)                                                                                                       | Done; route-card counts equal an independent count from the data file, 8/8 (verified)                                  |
| UI sample: search page = flights (summary, Best/Fastest/Earliest/Departure, Direct only, airline filter, expandable legs, self-transfer warning, no prices) + groups panel                                         | Done (verified in browser: GOI,GOX→HYD 11 direct; DBR→TRV 1-stop via HYD/DEL; DEL→LHR "international" note)            |
| Airport type-ahead for every airport (India + world, "all airports" for metros) via `/api/airports`; falls back to the bundled Indian list                                                                         | Done, unit-tested (verified)                                                                                           |
| Photos: 16 city + hero + 3 festival photos replaced (15 Unsplash License from the free CDN, 5 Wikimedia CC); credits updated; licence test now allows Unsplash License                                             | Done (Unsplash pages block scripted checks; free-CDN URL checked, page licence not re-read: claimed)                   |
| FAQ moved from home to `/how-it-works#faq`                                                                                                                                                                         | Done                                                                                                                   |
| Gates after the sample: typecheck, lint, format 0; full suite 130 files, 1,184 passed, 3 skipped; web production build OK                                                                                          | Verified                                                                                                               |
| E2E (local, reusing dev server): desktop Chrome 5/5 incl. the new search journey; mobile-chrome 2/2 search journeys after the sign-up rate limit cleared; Firefox not installed on this PC (CI runs it)            | Verified (Chrome + mobile Chrome); Firefox not run locally                                                             |
| Search page shows a price per flight, Cheapest sort, price level, "More on Google Flights" (flights missing from the DGCA file, e.g. 6E 6631), DGCA-vs-Google time differences; abroad: Google Flights list        | Done, unit-tested; checked by screenshot (verified)                                                                    |
| AeroDataBox key: RapidAPI says "not subscribed" (Basic plan not activated). Not needed now: SerpApi already gives flights abroad                                                                                   | Owner: optional                                                                                                        |
| Gates after prices: typecheck/lint/format 0; 131 files, 1,204 passed, 3 skipped; web build OK; SerpApi usage 5 of 250 this month                                                                                   | Verified                                                                                                               |
| Other pages (group, dashboard, admin, legal) not restyled beyond the theme colours                                                                                                                                 | Group page + auth buttons polished 15 Dec evening (see below); admin/legal unchanged                                   |

### UI polish, offers and colours (2026-12-15 evening, owner away, asked to fix and check everything)

- Bug the owner saw ("state update nahi hua"): a second search from the search page waited ~4 s for live
  prices with no feedback. Fixed: results are keyed by route+date so the new search shows at once, and the
  Search button shows "Searching…". Verified in Chrome: new heading after ~200 ms, sort change ~220 ms, back works.
- Colours by meaning: blue = trust and main buttons (login/register/join now blue too), green = low price and
  savings (cheapest tile, lowest row price, "Save ~₹X / person"), warm "sun" orange = offers, festival, groups.
- Home: hero + trust row, "Ways to pay less" (3 true cards), popular routes with checked prices, festival banner.
- `/offers` page: banner with three real numbers (₹0 to start/join, 10+ = group at Air India / AI Express,
  ₹199 per seat only if you accept), "Prices checked today" from the fare cache (`GET /flights/deals`, now with
  city names), group-fare and free-until-yes cards. **No made-up discounts**: owner can add real offers in
  `apps/web/src/content/offers.ts` (section hidden while the list is empty).
- Search page: fare tiles (Cheapest links to that flight), segmented sort, stops toggle, airline menu (now closes
  on choose / outside click / Escape: it used to stay open over the rows: bug found by click-test), airline names
  on two lines, "Fly together" panel in sun colours + phone jump link (hidden abroad).
- Group page: stepper shows names only on desktop; green savings line in the price card.
- Independent design review (Fable agent) of 16 screenshots: 11 must-fix points; fixed 1–6, 9, 10 and part of 2
  (phone range "₹23.5k–62k"). Not done (owner can decide): one-line search summary bar on phones, fewer "Estimate"
  badges on group cards, compact home cards on phones, duplicate Patna photo.
- Checked by script in Chrome (verified): 15/15 clicks pass (sort, direct only, airline menu, row expand, cheapest
  tile scroll, offers links, phone jump); no horizontal overflow at 1440/1366/390 on 12 pages; no console errors.
- SerpApi usage: 7 of 250 this month (verified via the free account API).
- Gates (verified): typecheck, lint, format 0; 132 files, 1,210 passed, 3 skipped; web build OK; E2E chrome 5/5 and
  mobile-chrome 5/5 (mobile first hit the sign-up rate limit "Too many attempts", passed on rerun 5 min later).
- Commits on local `feat/flight-search` (not pushed): `83d272e` + the review fixes commit.

### Skyscanner-level search round (2026-12-16; owner: "kuch bhi acha nahi hai", states/countries missing)

Owner compared us with skyscanner.co.in and asked to fix everything A–Z. Decisions (owner, 16 Dec): search
for everyone is the main job and group booking the special feature; stay on the free SerpApi plan, used
carefully. Not done on purpose: copying or scraping Skyscanner's design or data (terms and copyright); a
research agent listed their public features instead (`scratchpad/skyscanner-research.md`; Skyscanner pages
blocked automated reading, so that list is from secondary sources and marked as such).

Root causes found (verified by calling the API): "Bihar", "Uttarakhand", "Kerala" gave 0 results; "USA" gave
Concord airport; no "anywhere"; countries were only lists of airports.

| Step                                                                                                                                                                                                                                                                                           | State                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Airports carry ISO region + state name (OurAirports regions.csv); Pantnagar fixed to Uttarakhand; Shimla, Ballari, Mundra, Kuala Lumpur, Bali named as people search                                                                                                                           | Done, tested (verified)                                                                                   |
| Place search: whole state / country / one-airport state ("Ladakh" → Leh), aliases (USA, UK, UAE, Orissa, Sikkim → Bagdogra); cities stay above same-named states ("New York")                                                                                                                  | Done, tested; ~1 ms per query (verified)                                                                  |
| `GET /flights/explore` (state, country or anywhere: direct flights, fastest trip, airlines, only already-fetched prices) and `GET /flights/calendar` (direct flights per day + checked prices); neither spends a fare search                                                                   | Done, integration-tested on the real data (verified); anywhere from Delhi ~1.1 s first time, ~4 ms cached |
| Data quality: DGCA import no longer pairs arrival rows that make a flight faster than 15 min + 800 km/h (another rotation of the same number): 8,739 → 8,557 legs, 122 departures listed in the report; Goa→Hyderabad still 36 + 42 (independent count); Mundra was resolving to a US heliport | Done, tested (verified)                                                                                   |
| Slow "direct" flights (over twice the believable time + 30 min, e.g. IX 1370 Jaipur→Delhi 5 h 20) labelled "Direct · may stop"                                                                                                                                                                 | Done, tested (verified)                                                                                   |
| Web: To field offers Anywhere / states / countries with icons and opens `/explore`; date optional there                                                                                                                                                                                        | Done; browser flow verified                                                                               |
| `/explore`: city cards with photo, direct flights, fastest, airlines, checked price; sort most flights / fastest / price; direct only; state chips; 24 + "Show all"                                                                                                                            | Done (verified screenshots 1440 + 390, no overflow)                                                       |
| Results: filter column (stops, departure/arrival part of day, several airlines; each option shows count or lowest price), Best/Cheapest/Fastest tabs with price + time, 7-day date strip, groups as a banner with first 3 groups, rows sized by container queries                              | Done (verified screenshots 1440 / 1100 / 390)                                                             |
| Home "Explore India by state" with remembered "Flying from" city; header Flights / Explore / Groups / Offers / How it works; new `/groups` page                                                                                                                                                | Done (verified screenshots)                                                                               |
| `FARE_CACHE_FILE`: fetched fares + today's count survive restarts (dev: git-ignored `services/flights/.data/`)                                                                                                                                                                                 | Done, unit-tested; not yet seen writing a file in dev (no fare search spent to check)                     |
| E2E: explore Bihar from Delhi → Patna → direct filter → another day (desktop + phone)                                                                                                                                                                                                          | Passes (verified)                                                                                         |

- SerpApi: the dev log shows 25 fare searches since the 15 Dec restart (about 32 of 250 this month incl. the
  7 before). E2E runs open results pages and so spend searches (cached 6 h per route+date). Idea for the
  owner: run E2E with `SERPAPI_API_KEY` unset.
- Gates (verified 16 Dec): typecheck, lint, format 0; vitest 133 files, 1,233 passed, 3 skipped (before the
  last fare-store tests, which pass: services/flights 41/41); web production build OK; E2E chrome 5/5 + new
  journey on chrome and mobile-chrome.
- Local commits on `feat/flight-search` (not pushed): `269c979`, `0a0d4f3`, `4626cad`, `71bb671`, `03730bb`
  (return trips: One way / Return in the search card, return date, Outbound / Return switch on results,
  return-aware date strip), then the design-review commit below.
- Design review (Fable, 12 points) fixed on 16 Dec: one Cheapest number everywhere (Google-only offers join the
  list in Cheapest sort); "Direct" text gray (green only for low price); one kind of number per filter list
  (prices if any, else counts); date strip always shows direct count + checked price, phone shows 5 days with
  the chosen day in the middle; phone search folds into a one-line summary with Edit; group section moved
  below the flights with a "Fly together on this route" link in the header (search first, groups special);
  slimmer group banner; Direct-flights tile hidden on phone (strip repeats it); explore cards one line of meta,
  equal height, light placeholder, "Lowest price" sort hidden when nothing is priced; hero badge no longer
  says "live prices on every route"; `/groups` is a stacked list on phone (no clipped carousel); phone bottom
  nav Flights / Explore / Groups / Alerts / Account; "Also sort by" as 36 px chips; bigger row chevron.
  Effect (verified screenshot 390 px): first flight row at ~810 px from the top, was ~1,400 px.
  Gates 16 Dec (verified): typecheck, lint, prettier OK; vitest 1,240 passed (+ new date-strip test, web
  252); `next build` OK; E2E chrome + mobile-chrome 12/12 (2 mobile specs first hit the sign-up rate limit
  "Too many attempts", passed on rerun after 1 min). Item 9 (group card labels) skipped: owner decision earlier.
- Whole-month calendar (16 Dec, local commit after `d26ace2`): "See the whole month" under the date strip opens
  a Monday-first month grid (`?cal=YYYY-MM`, server-rendered links, no client JS): each day shows direct
  flights in the schedule and a price only if already checked (lowest of the month in green); months page
  from today's month up to 11 ahead; spends no SerpApi search. Verified: screenshots 1440 + 390 (no
  overflow), web tests 258 passed (6 new), typecheck/lint/prettier OK, explore E2E on chrome passed.

Known limits: DGCA's approved schedule is not what is actually flown (cancellations, retimings); reuse terms
of the DGCA PDFs are not stated (only "for information of general public"); connection margins are our
planning values, not airline minimum connection times.

## 1. Features (product brief)

| Feature                                                                                  | Status               | Where                                                |
| ---------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------- |
| Landing page (tagline, headline, how it works, savings example, demo labels)             | Done                 | `apps/web/src/app/page.tsx`, `/how-it-works`         |
| Photo design: hero, destination photo cards, festival tiles, group banner, `/credits`    | Done                 | `apps/web/public/images`, `image-credits.json`       |
| Group discovery and search (route, date, optional return, tolerance ±0–3, default exact) | Done                 | `/search`, groups `GET /groups/search`               |
| Create group (duplicate route+date refused: `MATCHING_GROUP_EXISTS`)                     | Done                 | `/groups/new`                                        |
| Join / leave (no duplicate membership, seat caps, 24 h rejoin cooldown)                  | Done                 | `/groups/[id]`                                       |
| Mobile number verification by one-time code, required to create or join (F6)             | Done (no real SMS)   | `/verify-phone`, identity `/me/phone/verification`   |
| Six-stage workflow + cancelled, automatic MIN_REACHED                                    | Done                 | `@ft/domain` status machine, admin status actions    |
| Airline quotes entered by admin (itemised), member confirms with names as on ID          | Done                 | `/admin/groups/[id]`, quote response dialog          |
| User dashboard (my groups, next step, notifications)                                     | Done                 | `/dashboard`                                         |
| Admin dashboard (analytics with Recharts, groups, users, bookings, CSV)                  | Done                 | `/admin/*`                                           |
| Notifications (in-app inbox; email/SMS adapters log only)                                | Done (in-app only)   | notifications service                                |
| Fare model in paise: ₹18,000 → ₹12,000 + ₹199 = ₹12,199, saving ₹5,801                   | Done, unit-tested    | `@ft/domain` fees                                    |
| Honesty: no live fares, no airline partnership claims, demo data labelled                | Done                 | seed uses "Illustrative demo figure"; demo banner    |
| Payments                                                                                 | Simulated only       | `PaymentProvider` port; no card data stored anywhere |
| Privacy: consents (append-only), DPDP erasure across services, grievance and legal pages | Done (needs counsel) | identity, `/legal/*`, `/grievance`                   |
| Cancellation / refund policy                                                             | Draft only           | `/legal/refunds` (marked "Draft for legal review")   |

## 2. Tests (verified 2026-12-12 on `develop`)

| Level                                                           | Result                                                                                                                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit + integration (Vitest, PGlite)                             | 118 files, 1,076 tests passed (+2 tests that run only on real PostgreSQL in CI)                                                                                                                                 |
| Cross-service system test (4 real processes)                    | 10/10                                                                                                                                                                                                           |
| E2E (Playwright)                                                | 20/20: 5 journeys × Firefox, Chrome, mobile Chrome (Pixel 7), WebKit; 0 hydration errors                                                                                                                        |
| Load (k6, dev machine under heavy other load)                   | 287 req/s, p95 217 ms, 0 errors in 23,014 requests (916 req/s, p95 52 ms earlier with less load; read path unchanged)                                                                                           |
| Concurrency (k6, phones verified via dev SMS outbox)            | 60 users on a 40-seat group: 40/40 seats, never oversold, 61/61 checks                                                                                                                                          |
| Old-browser simulation                                          | Popover API deleted in Firefox: polyfill loads, account menu opens/closes                                                                                                                                       |
| Static gates                                                    | `typecheck`, `lint`, `format:check` all exit 0                                                                                                                                                                  |
| Mobile audit vs MakeMyTrip, ixigo, Cleartrip, Google Flights    | `docs/research/04-measured-benchmark.md`: our JS 172–184 KB vs 0.9–2.2 MB; CLS 0; axe WCAG A/AA 0 violations (theirs 2–11 rules)                                                                                |
| Visual design vs the same sites (first screen, desktop + phone) | `docs/research/05-visual-design-comparison.md`: 0 text below WCAG contrast (theirs 14–20; Google 0); body 16 px; no install/login walls; weak spots: search not first on phones, 12 px min text vs Google 14 px |
| Paired speed run (phone, Slow 4G, 4× CPU, quieter machine)      | TBT 68–106 ms (theirs 0.7–2.5 s), LCP 0.86–1.14 s from localhost (favours us); `docs/research/04-measured-benchmark.md`                                                                                         |

Real PostgreSQL: the CI job "Integration tests on real PostgreSQL" (whole integration suite, lock races included)
passed on GitHub on 2026-12-12 (run 48983969198); locally there is no Docker, so `npm run verify:postgres` still
needs Docker access. Not covered yet: real iOS 16 Safari and real Android phones, Docker images, field timings from
a deployed host.

## 3. Bugs found and fixed today (all with a regression test)

- Web BFF did not forward the visitor's IP → the whole site shared one rate-limit bucket and one login-throttle key.
- Account erasure released seats already ticketed with the airline (resale risk) and could keep naming the erased user
  as an event recipient.
- Quote expiry ran an `UPDATE` on every public read → write-free reads + hourly job (380 → 916 req/s).
- Security review: 14 of 15 findings fixed, 1 partly (F6 seat squatting); F8d, F9 per-producer keys and F15 were done
  on branch `fix/events-hardening`, F9 Ed25519 event signatures on `fix/event-signatures-ed25519` (see the status
  table in `docs/security/SECURITY_REVIEW_2026-12-12.md`).
- Web typecheck failed in a fresh clone (missing route types) → `next typegen` before `tsc`.
- Playwright left 5 servers running after tests → graceful SIGTERM shutdown.
- CI `format:check` would have failed on 112 files → formatted.

## 4. Deployment readiness

| Item                                                 | State                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dockerfiles (node:24-alpine, non-root, healthchecks) | Written, **never built** (user is not in the `docker` group)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `docker-compose.yml` (Postgres, per-service roles)   | Written, **never run**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| GitHub Actions (CI, CodeQL, dev/staging/prod deploy) | CI (11 jobs: quality on Node 20/24/26, real PostgreSQL, E2E, audit, 5 Docker image builds) and CodeQL **pass** on `main` `b709d53` (2026-12-12). Deploys are opt-in (`DEPLOY_ENABLED`) and skip until a host exists. The real-PostgreSQL job's occasional failures were Node itself aborting (`V8 ... Check failed: jit_page.has_value()`, Node 24.22.3 on GitHub's runner) while the system test booted a service; found through the new annotations, the system test now restarts a service only for that signature                                                                                                   |
| Free public demo (Vercel + Render + Neon)            | 2026-12-13: `render.yaml`, `deploy/render` (all-in-one image + launcher), `apps/web/vercel.json`, guide §9. Launcher run locally (4 processes, PGlite): seed 7 groups + 50 travellers, login via gateway with `EDGE_PROXY_SECRET`, events delivered. Memory measured locally without PGlite share: gateway 78 MB, launcher 60 MB, DB services ~90–140 MB each; CI job "All-in-one image" booted it on real PostgreSQL with `--memory 512m`: seeded, featured groups served, **198 MiB / 512 MiB** after the seed (run 49109428864, `cd0a30b`). **Not yet deployed**: needs the owner's Vercel, Render and Neon accounts |
| Secrets                                              | None committed; `.env.example` has placeholders that production refuses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Production checklist                                 | `docs/DEPLOYMENT_GUIDE.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### What the owner needs to provide

1. Done 2026-12-12: pushed to `github.com/devagarwal2468/Fly_Together` (public). Dependabot: the first 10 PRs were
   closed by Dependabot itself after the new `.github/dependabot.yml` (action bumps applied in `0589b7e`, SHAs
   checked against release tags; Node 25 = end-of-life, never merged). #11 (tailwindcss 4.3.5, Playwright 1.65)
   merged. Open majors, each checked locally on 2026-12-12 and **blocked**, not forgotten:
   - #13 ESLint 10, #15 @eslint/js 10: `eslint-config-next` 16.5.1 pulls `eslint-plugin-import` 2.32.0, whose peer
     range stops at ESLint 9.
   - #18 TypeScript 7: `@typescript-eslint/parser` 8.75 and `eslint-config-next` 16.5.1 accept TypeScript < 6.1.
   - #16 jest-dom 8 (needs Vitest 5), #17 jsdom 31, #19 tsup 9, #12 Vitest 5, #14 coverage-v8 5: need Node ≥ 22.
     Node 20 is end-of-life (April 2026) but CI and this PC still run it. **Owner decision:** drop Node 20 (engines
     `>=22`, CI matrix 22/24/26, install Node 24 on the dev PC) — then these can be taken one by one.
2. Docker access to build and run the stack locally: `sudo usermod -aG docker $USER`, then log out and in. Then
   run `npm run verify:postgres` (integration suite on real PostgreSQL) and `docker compose up --build`.
3. For any public deployment: a host, a managed Postgres in an Indian region, real secrets in a secret manager, and
   legal review of the privacy, refund and grievance pages.
4. Before taking real users or money: move off the university Claude account (education and research use only).

## 5. Technical debt and open risks

- **Seat squatting (F6):** caps exist and a verified mobile number (one per active account) is required to create or
  join; a refundable deposit is still open (needs a real payment gateway, not simulated).
- **No SMS provider:** the `SmsSender` port has only a log-only adapter; production answers 503 to every code request.
  A provider registered on a DLT platform (TRAI rules), with a sender ID and an approved OTP template, is needed before
  launch. Per-IP daily caps (30) can hit users behind carrier CGNAT; tune with real traffic.
- **Event signatures (F9, fixed):** Ed25519; consumers hold only public keys, so a compromised consumer cannot forge
  another producer's events. Still true by design: a compromised producer can sign its own event types, and the
  destination is not signed (harmless while every subscriber gets the same events; revisit if that changes).
  Operators must now generate two event key pairs and `IDENTITY_HASH_SECRET` (`docs/DEPLOYMENT_GUIDE.md`).
- **Consent withdrawal (F8d)** reaches groups asynchronously (normally < 1 s, longer while groups is down); a
  confirmation in that window is cancelled when the event arrives. Withdrawals made before this change were never sent
  (no backfill; nothing is deployed yet). Whether the member's contact phone counts as airline data is open (kept today).
- **Retention numbers** (35-day dedupe, 30-day dead letters) were reasoned from the relay rules, not tuned on real
  traffic; the purge indexes were created without `CONCURRENTLY` (fine while tables are small).
- **Registration reveals whether an email exists** (`EMAIL_TAKEN`), a deliberate UX trade-off for now.
- **Rate limits:** per process by default; set `REDIS_URL` when running several gateway replicas so they share one
  budget (tested on real Redis in CI). If Redis is down, requests pass unthrottled rather than failing (logged).
  Identity's sign-in throttle was already shared: it lives in the `login_throttle` table.
- **Refresh-token dedupe in the web app** is per process (several web replicas need sticky sessions or a shared lock).
- **Web behind no proxy** (`WEB_TRUSTED_PROXY_HOPS=0`) trusts the client's `X-Forwarded-For`; production must run the
  web app behind a proxy and set it to 1 or more.
- **Boot-time migrations** now hold a PostgreSQL advisory lock, so replicas starting together apply each migration
  once (tested on real PostgreSQL in CI). A separate migrate step before rollout is still the cleaner deploy shape.
- **Cancellation/refund terms** are placeholders; airline quotes are entered manually (no GDS/NDC integration).
