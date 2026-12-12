# 04: Measured benchmark against Indian and global flight sites (2026-12-12)

This page records one measured comparison of FlyTogether's public pages with the flight landing pages of
MakeMyTrip, ixigo, Cleartrip, Skyscanner and Google Flights. It shows where we stand on the numbers a
user's phone actually feels: page weight, layout stability and accessibility. It is **not** a claim
that FlyTogether is a better product: those sites do far more (live fares, offers, payments).

## Method

- **Tool:** `scripts/audit-mobile.mjs`, run with Playwright and Google Chrome 148, axe-core 4.14.1.
- **Device:** Pixel 7 viewport, emulated with Lighthouse's mobile defaults: Slow 4G (150 ms RTT, 1.6 Mbps
  down, 750 kbps up) and 4× CPU slowdown.
- **Loads:** a fresh browser profile per load (no cache), 3 loads per URL, median reported.
- **Metrics:** FCP, LCP, CLS and TBT from the browser's Performance APIs. Bytes and requests from the
  network log.
- **Accessibility:** axe-core with the WCAG 2.0/2.1/2.2 A and AA rule tags, on the last load.
- **Where the sites ran:** FlyTogether ran as a production build (`next start`) on the same machine, with
  seeded demo data. The other sites were loaded from the internet. Throttling applies to both, but our
  server had no real distance to cover.
- **Raw data:**
  - `docs/research/data/2026-12-12-audit-flytogether.json`
  - `docs/research/data/2026-12-12-audit-competitors.json`

**Reliability of the numbers:**

| Metric                | Reliable? | Why                                                                                                                                                               |
| --------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JS bytes, total bytes | Yes       | Network-log counts                                                                                                                                                |
| Requests              | Yes       | Network-log counts                                                                                                                                                |
| CLS                   | Yes       | Layout stability                                                                                                                                                  |
| axe violations        | Yes       | Rule results                                                                                                                                                      |
| TBT, FCP, LCP         | **No**    | Other jobs shared the machine (load average 5–120 during the runs); one of our own pages read 75 ms TBT in one run and 1,854 ms in the next. Do not compare them. |

## Results

### FlyTogether (7 public pages)

| Page             | JS (KB) | Total (KB) | Requests | CLS | axe WCAG A/AA violations |
| ---------------- | ------: | ---------: | -------: | --: | -----------------------: |
| `/`              |     172 |        337 |       25 |   0 |                        0 |
| `/search`        |     184 |        347 |       31 |   0 |                        0 |
| `/groups/[id]`   |     180 |        324 |       21 |   0 |                        0 |
| `/how-it-works`  |     175 |        322 |       26 |   0 |                        0 |
| `/login`         |     177 |        340 |       32 |   0 |                        0 |
| `/register`      |     177 |        339 |       31 |   0 |                        0 |
| `/legal/privacy` |     172 |        311 |       23 |   0 |                        0 |

### Flight landing pages, same method

| Site (URL)                         | JS (KB) | Total (KB) | Requests |   CLS | axe violations: rules / elements | Main rules failing                                                                                                                            |
| ---------------------------------- | ------: | ---------: | -------: | ----: | -------------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------- |
| MakeMyTrip (`/flights/`)           |   1,238 |      1,796 |       99 | 0.372 |                           4 / 46 | colour contrast (42), image-alt (2, critical), form label (1, critical), zoom disabled                                                        |
| ixigo (`/flights`)                 |   2,146 |      2,436 |      154 |     0 |                           4 / 24 | colour contrast (13), links in text not distinguishable (8), scroll region not focusable, zoom disabled                                       |
| Cleartrip (`/flights`)             |   2,222 |      4,229 |      174 | 0.085 |                         11 / 822 | colour contrast (408), touch target size (379), ARIA structure (24, critical), unnamed button and link                                        |
| Google Flights (`/travel/flights`) |     943 |      1,600 |       47 | 0.036 |                            2 / 5 | label-in-name mismatch (4), zoom disabled                                                                                                     |
| Skyscanner (`skyscanner.co.in`)    |       — |          — |       14 |     — |                                — | **Not comparable:** the page served to the automated browser was a short interstitial (title "Skyscanner", 14 requests) and axe could not run |

"Zoom disabled" is axe's `meta-viewport` rule. It flags a viewport tag that blocks pinch-zoom (WCAG 1.4.4).

## What this shows, and what it does not

**Shows:**

- **Page weight.** Our public pages send about 172–184 KB of JS (gzip on the wire). The measured travel
  sites sent 0.9–2.2 MB of JS on their flight landing page. On a Slow-4G phone, that is the difference
  between about 1 s and 5–11 s of JS download alone.
- **Layout stability.** CLS is 0 on all seven of our pages. MakeMyTrip measured 0.372 in this setup
  (above Google's 0.25 "poor" limit).
- **Accessibility.** axe finds no WCAG A/AA violations on our seven public pages. The measured sites
  have 2–11 failing rules, mostly colour contrast. Automated checks find only part of real accessibility
  problems, so this is a floor, not proof of full WCAG conformance.

**Does not show:**

- **Speed.** Timing metrics (FCP/LCP/TBT) were not stable on the shared machine. A fair speed
  comparison needs our site deployed on a real host in India and measured from the same network, for
  example with PageSpeed Insights / CrUX field data once real traffic exists.
- **Like-for-like pages.** The competitors' pages carry live search, offers, personalisation, analytics
  and ads. Ours carries demo data. Their weight buys features we do not have.
- **Product quality.** Booking success, fare quality and support are not measured here.

## Issues this audit found in our own pages (fixed the same day)

1. **Logo link name (WCAG 2.5.3, serious, every page).** The `aria-label` "FlyTogether India, home"
   did not contain the visible text as a single run. The name now comes from the visible text plus a
   screen-reader-only ", home".
2. **CLS 0.305 on `/search`.** Inter swapped in late and re-wrapped the summary line from two lines
   to one, shifting the form and results by 24 px. Inter now uses `display: optional`. Three runs
   gave CLS 0.

## Re-running

Start the stack (`npm run dev -- --api`, `npm run seed`), build and start the web app
(`npm run build -w @ft/web && npm run start -w @ft/web`), then:

```bash
node scripts/audit-mobile.mjs flytogether /tmp/ours.json "http://localhost:3000/" "http://localhost:3000/search?from=BLR&to=DEL&date=2027-10-26"
```

Run it on a quiet machine, or on the deployed site, before quoting timing numbers.

See also [05 — visual design comparison](05-visual-design-comparison.md) for fonts, colours, call-to-action and
text contrast on the first screen.
