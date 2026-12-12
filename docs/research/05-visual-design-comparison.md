# 05 — Visual design comparison (measured, 2026-12-12)

Companion to [04 — measured benchmark](04-measured-benchmark.md) (bytes, CLS, axe) and
[02 — design system](02-design-system.md) (the research behind our tokens). This document compares what the
**first screen** actually looks like and measures the design facts that can be measured: fonts, type sizes,
colours by painted area, the main call to action, text contrast and tap-target size.

Raw data: [`data/2026-12-12-design-compare.json`](data/2026-12-12-design-compare.json). Script:
`scripts/design-compare.mjs`. Screenshots of other companies' pages were reviewed but are **not committed**
(third-party content); rerun the script to regenerate them.

## Method

- System Google Chrome 148 driven by Playwright, `en-IN` locale, `Asia/Kolkata` time zone.
- Two viewports: desktop 1440×900 and phone (Pixel 7 emulation, 412×915).
- Each page is loaded, then the script waits 4 s so client rendering and late banners can settle. Only the first
  screen is measured.
- **Colours** are opaque background colours weighted by the area they paint on the first screen.
- **CTA** is the largest button or link with a dark, opaque background.
- **Text contrast** is checked per WCAG 1.4.3 against the first opaque ancestor background.
- **Small targets** are interactive elements under 24×24 CSS px (WCAG 2.2 SC 2.5.8). The spacing exception is
  ignored, so the count is an upper bound.
- **Pages:**
  - FlyTogether: the home page (`/`) and a search for BLR → DEL, from a production build (`next start`) with
    seeded demo data.
  - Competitors: MakeMyTrip `/flights/`, ixigo `/flights`, Cleartrip `/flights`, Google Flights, and
    Skyscanner India.

### Pages that could not be measured

| Site and viewport  | What was served instead                                           |
| ------------------ | ----------------------------------------------------------------- |
| MakeMyTrip desktop | HTTP/2 protocol error on both attempts (automated Chrome refused) |
| ixigo desktop      | A "429 too many requests" page                                    |
| Skyscanner, both   | An "Are you a person or a robot?" challenge                       |

The MakeMyTrip phone page loaded with a login bottom sheet open, so its numbers include that sheet. These sites
block automated browsers, so the comparison covers the pages they did serve and nothing more.

## Results

| Site · viewport          | Text font (heading font)              | Body / smallest text | Main CTA (fill / text, contrast)      | Text below contrast minimum | Targets < 24 px |
| ------------------------ | ------------------------------------- | -------------------- | ------------------------------------- | --------------------------- | --------------- |
| **FlyTogether home** D   | Inter (Plus Jakarta Sans 64 px / 800) | 16 / 12 px           | `#C84B01` / white, 4.71:1, 52 px tall | **0 of 36**                 | 4 of 18 ¹       |
| **FlyTogether home** P   | Inter (Plus Jakarta Sans 37 px / 800) | 16 / 12 px           | `#C84B01` / white, 4.71:1, 52 px      | **0 of 25**                 | 0 of 14         |
| **FlyTogether search** D | Inter (Plus Jakarta Sans 36 px / 700) | 16 / 12 px           | `#0F2248` / white, 15.64:1, 52 px     | **0 of 60**                 | 1 of 23 ²       |
| **FlyTogether search** P | Inter (Plus Jakarta Sans 28 px / 700) | 16 / 12 px           | `#0F2248` / white, 15.64:1, 52 px     | **0 of 33**                 | 1 of 19 ²       |
| Google Flights D         | Roboto (Google Sans 36 px / 400)      | 14 / 14 px           | `#1A73E8` / white, 4.51:1, 40 px      | 0 of 26                     | 1 of 27         |
| Google Flights P         | Roboto (Google Sans 24 px / 500)      | 14 / 14 px           | `#1A73E8` / white, 4.51:1, 40 px      | 0 of 20                     | 1 of 18         |
| Cleartrip D              | Inter (Inter 30 px / 600)             | 12 / 10 px           | `#FF4F17` / black, 6.38:1, 56 px      | 14 of 51                    | 27 of 40        |
| Cleartrip P              | Inter                                 | 16 / 10 px           | `#FF4F17` / black, 6.38:1, 40 px      | 20 of 47                    | 0 of 12         |
| ixigo P                  | Figtree (Playfair Display 20 px)      | 16 / 10 px           | gradient fill, not measured ³         | 15 of 49                    | 0 of 37         |
| MakeMyTrip P             | Lato (Lato 16 px)                     | 16 / 10 px           | login sheet open ⁴                    | 15 of 66                    | 0 of 7          |

D = desktop, P = phone.

**Notes:**

1. The four small "targets" on our home page are the visually hidden radio inputs of the date-flexibility chips.
   Their labels (at least 32 px tall) are what people tap, so no real target is too small.
2. The small target on our search page is the group title link, measured at 185×20. The card uses a stretched
   link (`after:absolute after:inset-0`), so the whole card is the target. This is a false positive.
3. ixigo's "Search Flights" button fills with a gradient (`background-image`), which this script does not read.
4. The largest dark button on the MakeMyTrip phone page was the disabled grey "CONTINUE" of the login sheet.

### Colour on the first screen (share of opaque painted area)

| Page                 | Main colours                                                                           |
| -------------------- | -------------------------------------------------------------------------------------- |
| FlyTogether home D   | navy-50 `#F2F6FD` 57% · white 33% · demo banner `#FFF9E2` 7% · orange-600 `#C84B01` 2% |
| FlyTogether search D | white 85% · demo banner 8% · navy-900 `#0F2248` 2%                                     |
| Google Flights D     | white 92% · blue `#1A73E8` 3% · blue tint `#E8F0FE` 3%                                 |
| Cleartrip D          | white 80% · blue `#5295FF` 8% (promo) · black 4% · orange `#FF4F17` 1%                 |
| ixigo P              | white 79% · grey-blue tints (`#F5F6FA`, `#F0FBFF`) 16%                                 |
| MakeMyTrip P         | white 85% · greys 10% · blue tint `#EAF5FF` 3%                                         |

All of them are mostly white with one saturated accent. Ours follows the same pattern: navy ink, one orange
accent per view, a light navy tint behind the hero. Google Flights is the most restrained; Cleartrip and
MakeMyTrip spend first-screen area on promotions.

## What the screenshots show (reviewed by eye, 2026-12-12)

### Where FlyTogether is at or above their level (measured)

- **Readable text.** Every measured text element on our pages meets WCAG contrast. MakeMyTrip, ixigo and
  Cleartrip fail on 14–20 elements each; Google Flights also passes everything.
- **Smallest text.** Ours is 12 px, used for field labels and badges. The Indian OTAs go down to 10 px; Google
  Flights' smallest is 14 px, which beats us.
- **Body text.** Ours is 16 px on both viewports. Cleartrip's desktop body text is 12 px.
- **Nothing in the way.** We show no app-install banner, no discount pop-up and no login wall over the search.
  MakeMyTrip opens a login sheet on phones, Cleartrip opens a login modal and a cookie bar on desktop, and
  ixigo and Cleartrip show "install the app" strips. Our only strip is the demo-data disclosure, which honesty
  requires.
- **One consistent accent.** The home page uses one orange call to action; search uses navy for the primary
  action, as the design system specifies (02 §0, rule 5). Our orange CTA is 4.71:1 with white text, which passes
  AA; Google's blue is 4.51:1.

### Where they are better, or where we cannot claim to match them

- **Search first on phones.** MakeMyTrip, ixigo, Cleartrip and Google Flights put the search form at the top of
  the phone's first screen. Our home page leads with the headline and pitch, and the search card starts about
  halfway down. The button is still visible without scrolling on a Pixel 7, but people coming back to search
  again get there faster on their sites. This trade-off was chosen on purpose: a new kind of product has to
  explain itself first. It should be tested, not assumed (see below).
- **Smallest text.** Google Flights' 14 px minimum is better than our 12 px.
- **Content depth.** They show special fares (student, senior citizen, armed forces), offers and route-deal
  carousels backed by live inventory. We cannot match these honestly: we show no live fares and have no airline
  partnerships.
- **Brand illustration.** Google Flights and Skyscanner use custom illustration. Ours is an abstract
  route-arc graphic; there is no illustrator on the team.

### Fixed because of this review

- **Desktop search left half the page empty** when it returned one or three groups: the old layout was a
  2-column card grid. Results now sit in one wide column next to a sticky "Not your date?" panel. The panel
  offers to start a group for the searched route and repeats the three promises from the home page. All three
  pages share them through a `TrustPoints` component, so the wording cannot drift.
- **The loading skeleton matches the new layout**, so the page does not shift when results arrive.
- **Checked afterwards:**
  - The search and home pages still show 0 axe violations and CLS 0, with JS unchanged at 184 / 172 KB.
  - Both pages render FCP and LCP in 1.2–1.3 s on emulated Slow 4G with 4× CPU throttling, on this
    (loaded) machine.
  - **TBT** was 545–627 ms in that run while about 14 of 20 cores were busy with other work. In a paired run on
    a quieter machine it was 68–106 ms, under Lighthouse's 200 ms "good" mark; Google Flights was 696–709 ms
    in the same run ([04, paired timing run](04-measured-benchmark.md#paired-timing-run-later-on-2026-12-12-quieter-machine)).

## After the photo redesign (measured 2026-12-12, evening)

The first comparison found the competitors' strongest advantage was imagery: our pages were text and numbers only.
The redesign added a full-bleed hero photo with the search card over its edge, destination photos on every group
card, festival photo tiles, a photo banner on the group page and a photo closing band (37 Wikimedia Commons photos,
CC BY / CC BY-SA, credited on `/credits`). Same tools as above, on a production build served from this machine.

| Page (ours)                 | Text below WCAG contrast | Smallest text | Targets under 24 px | CTA contrast |
| --------------------------- | ------------------------ | ------------- | ------------------- | ------------ |
| Home, desktop / phone       | 0 of 32 / 0 of 23        | 12 px¹        | 4² / 0              | 4.71:1       |
| Search, desktop / phone     | 0 of 63 / 0 of 30        | 12 px         | 1² / 0              | 15.64:1      |
| Group page, desktop / phone | 0 of 57 / 0 of 36        | 12 px¹        | 1² / 0              | 4.71:1       |

¹ The first run measured 11 px: the photo credit captions. They were raised to 12 px (`text-xs`) and the rebuilt page
was checked. ² Same false positives as before: visually hidden radio inputs whose labels are the real targets, and a
stretched-link title.

Caveat: the contrast check compares text with the opaque colour painted behind it. Over a photo that is the navy scrim
and gradient we lay on top, not the photo itself, so for text on photos this number is a lower bound on the problem,
not proof. By eye on the screenshots, white text reads clearly on the photos we looked at (the hero, the three festival photos and the seven destination cities in the demo groups); the other 26 city photos were not checked with text on top.

Mobile audit (`scripts/audit-mobile.mjs`: Pixel 7, Slow 4G, 4× CPU, median of 3 fresh loads, axe-core WCAG 2.2 A/AA):

| Page   | LCP    | CLS | TBT    | JS     | Total transfer | axe violations |
| ------ | ------ | --- | ------ | ------ | -------------- | -------------- |
| Home   | 1.18 s | 0   | 168 ms | 177 KB | 561 KB         | 0              |
| Search | 1.16 s | 0   | 192 ms | 196 KB | 384 KB         | 0              |
| Group  | 1.11 s | 0   | 86 ms  | 192 KB | 374 KB         | 0              |

Served from localhost, so LCP favours us (no real network). TBT is higher than the earlier paired run (102 / 68 ms),
but the machine's load average was 10 to 30 during this run against 2 to 6 then, so the two are not comparable; a
paired re-run on a quiet machine is needed before claiming a change. Photos arrive as AVIF/WebP at the width each
layout needs, with a blurred placeholder, which is why CLS stays 0.

Data: `data/2026-12-12-redesign-design-compare.json`, `data/2026-12-12-redesign-audit.json`. Not re-measured: the
competitors (numbers above are from the same day).

## How to judge "as good as or better than" next

Measured design facts are not the same as people finding the product easy to use. The next measurable step is a
**5-person task test** with students at the TBI. Give each person three tasks on a phone:

1. Find a group from Bengaluru to Delhi around 26 October.
2. Join it.
3. Explain what they would pay and when.

Record task success, time and errors. As a baseline, run the closest equivalent task on an existing site,
for example asking an airline or OTA for a group fare through its own enquiry page. Check that such a page
exists before the session; this review did not. Nielsen Norman Group's widely cited guidance is that about
five users surface most major problems in a qualitative test. This answers the "search first or pitch first"
question above with evidence instead of opinion.
