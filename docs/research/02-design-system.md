# 02 — Design System & UX Research (FlyTogether India)

Date: 2026-12-12 · Status: spec ready for implementation (Tailwind CSS v4.3.x, Next.js 16, `next/font/google`)
Brand line: **Together We Fly. Together We Save.** · Hero headline: **Go Home for the Festivals. Not Broke.**

Conventions used in this document:

- `[Rn]` = source listed in §7. **UNVERIFIED** = I could not confirm it from a primary source in this session; treat as a lead, not a fact.
- **(measured)** = I computed or checked it myself today (scripts in §7.2). **(design choice)** = my recommendation, not a value from a standard.
- Nothing here copies another company's logo, colours, illustrations or proprietary fonts. Reference products were studied for _principles_; every token below is original and was generated from an OKLCH lightness curve (§2.2).

---

## 0. Summary — the ten decisions that matter

1. **Look:** white canvas, deep-navy ink (`navy-900 #0F2248`), orange used sparingly as the _accent and action_ colour, rounded cards, layered navy-tinted shadows, no glass, no gradients behind text.
2. **Fonts:** **Plus Jakarta Sans** for display (headings, big prices) + **Inter** for UI/body. Both SIL OFL, both on `next/font/google`. Hindi fallback **Noto Sans Devanagari**, loaded only on Hindi routes.
3. **₹ glyph trap (measured):** in every Google Font checked, `₹` (U+20B9) is in the **latin-ext** file, not `latin`. Inter's latin-ext file is 83 KiB, Plus Jakarta Sans's is 21 KiB. So every amount renders through one `<Money>` component that uses the display font. Inter then needs only its `latin` file.
4. **Orange is text-safe only from `orange-600` (#C84B01, 4.71:1 on white) and darker.** `orange-500` (3.48:1) is for fills, bars, icons and large text ≥ 24 px only. `orange-400` and lighter are decoration only.
5. **Primary button = navy.** The **accent CTA** (white on `orange-600`, 4.71:1) is limited to one per view: the hero "Find my group" and the "Join this group" action.
6. **Estimate ≠ quote.** Every fare is labelled with what it is. **Estimate** gets a navy outline badge plus its source and date. **Airline quote** gets a green badge plus its validity time. Totals are all-inclusive from the first screen, because India's 2023 dark-pattern guidelines name _drip pricing_ and _false urgency_ [R20].
7. **Countdowns show only real deadlines** that come from the database, never a timer that resets on reload.
8. **Six-stage status timeline** is one shared component. It is horizontal on desktop, vertical on mobile, and always has a text label (never colour alone).
9. **Mobile first at 360 px width.** Bottom nav with 4 items. Bottom sheets for city search, dates and filters. Sticky bottom action bar on group detail.
10. **Performance budget for low-end Android:** ≤ ~100 KiB of fonts on first load (measured sizes in §2.4). No `backdrop-filter`, no autoplay video, no hero photos above the fold. Interaction feedback within ~100 ms. Respect `prefers-reduced-motion`.

---

## 1. Research findings per reference product

What each product does well, what FlyTogether should learn from it, and what we must _not_ copy.

### 1.1 Stripe — colour-system engineering

- Stripe rebuilt its palette in **CIELAB**, a perceptually uniform space. The goal was to stop hue-by-hue trial and error, and to make each hue follow the same lightness curve so that contrast is predictable [R1].
- Their rule (quoted from the post): _"Any two colors are guaranteed to have sufficient contrast for small text if they are at least five levels apart."_ Icons and large text need four levels apart [R1]. This rule holds for **their** scale only.
- They note that accessible doesn't mean vibrant: contrast and vibrancy are separate goals. Darkening simple tints produced "muddy" colours, so hues had to be tuned by hand [R1].
- **Lesson for us:** generate every ramp from one shared lightness curve (OKLCH, the modern successor to Lab in CSS), then state a pairing rule that was _measured_, not assumed. §2.2 does this.
- **Do not copy:** Stripe's purple/blurple brand or its gradient hero art. Stripe's typeface is proprietary (**UNVERIFIED** which face is current), and we don't need it.

### 1.2 Linear — restraint, hierarchy, density

- In the March 2024 redesign, theme generation moved to **LCH** with three inputs (base colour, accent colour, contrast) instead of 98 variables. They reduced how much blue went into the neutrals, and they can produce high-contrast themes automatically [R2].
- Typography: _Inter Display_ for headings "to add more expression", regular **Inter** for the rest of the UI [R2]. Since Inter 4.0, the Display designs are an `opsz` axis inside the variable font [R4]. Google Fonts serves Inter with `opsz 14–32` (measured).
- The March 2026 refresh moved to warmer, less saturated greys, dimmed the sidebar so the work area leads, reduced icons and decorative backgrounds, and cut separators [R3]. Two principles from that post: _"Don't compete for attention you haven't earned"_ and _"Structure should be felt not seen"_ [R3].
- **Lesson for us:** neutrals tinted toward the brand hue (our greys carry a little navy). Few dividers, with spacing doing the grouping. Secondary navigation visually quieter than content. Admin tables can be dense without being noisy.
- **Do not copy:** Linear's dark-first aesthetic and its product chrome. Our audience is first-time group travellers, not software teams.

### 1.3 Airbnb — a system of principles, and the cost of a custom font

- The Design Language System is built on four principles: **Unified** ("no isolated features or outliers"), **Universal** ("welcoming and accessible"), **Iconic**, and **Conversational** ("our use of motion breathes life into our products") [R5]. The primary article on airbnb.design was unreachable from this network, so this list comes from the Design Principles FTW summary.
- Airbnb Cereal is a **proprietary** typeface made with Dalton Maag (launched May 2018) [R6]. We cannot use it, and should not imitate it.
- In May 2025 Airbnb moved to a "dimensional" design system with 3D iconography and an animated interface [R7]. Press framed this as part of a wider move away from flat UI [R8].
- **Lesson for us:** the _search pill_ idea (one bar, segmented fields, one strong action) and generous whitespace around a single primary task. Motion that explains state ("Conversational") rather than decorating. Every new component must fit the system (Unified).
- **Do not copy:** Airbnb's coral/red brand colour, the Bélo logo, its 3D icon style, or its photography-led cards. A route has no "listing photo", and stock city photos would be meaningless (see §5).

### 1.4 Google Flights — honest price context

- **Price insights:** current prices are labelled _low / typical / high_ against past averages for the route [R9]. "Cheapest time to book" appears **only "for searches with reliable trend data"** [R9]. Tracking notifies users when prices "drop significantly" [R9].
- The **Dates** view shows which travel dates have the best fares. The **Price graph** shows fare trends by week or month for flexible travellers [R10].
- The price-guarantee badge appears only where Google is "especially confident", and it was a US-only pilot [R9].
- **Lesson for us:** (a) always put a number in context: our solo-fare reference vs the group target. (b) Show the "insight" UI **only when the data supports it**, otherwise show nothing. (c) A badge that makes a promise must be backed by a policy. Our "Estimate" badge therefore links to _how we estimate_.
- **Do not copy:** Material/Google visual style, the Google colour set, or its exact low/typical/high slider graphic.

### 1.5 Kayak — forecasts with stated confidence

- Price Forecast predicts whether fares will rise or fall over the next 7 days. It shows a **confidence level** and appears **only when there is enough historical data for the route**. Kayak says recommendations are "not perfect" and "can't be guaranteed" [R11].
- **Lesson for us:** our group-fare _estimate_ should carry its basis ("based on N fares seen for DEL→PAT in the last 30 days", or "admin estimate") and its date. If no basis exists, show "No estimate yet" rather than a made-up saving.

### 1.6 Skyscanner — open design system, flexible dates

- Backpack, Skyscanner's web design system, was open source (Apache-2.0) with `bpk-component-calendar` and `bpk-component-datepicker` packages. The public repo is now **archived**; the final public release is `@skyscanner/backpack-web@43.16.0` [R12].
- _Whole Month_ shows daily fares across a chosen month in a calendar or chart. _Cheapest Month_ finds the lowest-priced month, from the "Flexible dates" option [R13]. Sources disagree on how many days of search data back these views (4 vs 8 days) — **UNVERIFIED** [R13].
- **Lesson for us:** a "flexible ±3 days" toggle in the date picker, and a calendar that can show _where groups already exist_ (dots on dates), which is our equivalent of price-in-cell.
- **Do not copy:** Backpack components or tokens directly. Apache-2.0 would permit reuse with attribution, but they carry Skyscanner's visual identity.

### 1.7 MakeMyTrip, ixigo, Cleartrip (Indian OTAs)

- **Fare calendars are standard in India.** Cleartrip's fare-calendar FAQ describes colour-coded "best fare per day", with the lowest fares in pink [R14]. MakeMyTrip's fare calendar is described only by third parties (**secondary**) [R15].
- **ixigo** spells out time-boxed commitments precisely. Price Lock holds a fare "for 4 hours to up to 14 days", and the user pays the lower price if fares drop. Smart Lock has a 4-hour holding period, a non-refundable lock fee, and an explicit exclusion list (Assured fares, business class) [R16]. _Lesson:_ our "pool closes", "quote valid until" and "confirm by" deadlines need the same precision: an exact date and time in IST, plus what happens when they pass.
- **MakeMyTrip "Price Drop Protection"** (refund the difference if the fare drops after booking) is reported by trade press only [R17], **secondary**. _Lesson:_ Indian travellers worry about fares moving after they commit, so explain plainly what happens to _their_ fare if the group quote changes.
- **Cleartrip's** 2012 iPhone app carried over its two-column split-screen round-trip search. Its mobile web later moved from a dated yellow palette to white and blue. The team stated a principle of taking the best concepts from the apps without mimicking apps on mobile web [R18] (secondary reports quoting the company blog).
- I found **no primary design write-ups** from MakeMyTrip or ixigo design teams. Claims about their current UI layouts would come from my own observation of the live apps and are not included.
- **Do not copy:** MakeMyTrip's red/blue, ixigo's orange brand, Cleartrip's orange "c" mark, or any of their illustration styles.

### 1.8 Akasa Air — the brand we must stay clear of

- Akasa's identity is the **"Rising A"** symbol, inspired by the rising sun, a bird in flight and an aircraft wing. The brand colours are **"Sunrise Orange" and "Passionate Purple"**, the tagline is "It's Your Sky", and the identity was launched digital-first in December 2021 [R19].
- **Implication:** an Indian aviation brand is already strongly linked to an _orange + sunrise + ascending-letter_ look. FlyTogether must **not** pair orange with purple, use a sunrise/rising motif in the logo, or use an "A"-shaped ascending mark. Our orange is a deeper marigold/burnt orange (`#C84B01`/`#E66003`), anchored by navy rather than purple. Akasa's exact hex values are **UNVERIFIED** (not in the press release). Before final brand sign-off, the owner should compare swatches visually against the live akasaair.com and also IndiGo's indigo (**UNVERIFIED** hex).

### 1.9 Cross-cutting evidence (standards and Indian rules)

- **WCAG 2.2 additions to design for** [R21]: 2.4.11 _Focus Not Obscured (Minimum)_ (AA): sticky headers and bottom bars must not fully cover the focused element. 2.5.8 _Target Size (Minimum)_ (AA): targets at least 24×24 CSS px, or spaced so a 24 px circle doesn't overlap another target. 2.5.7 _Dragging Movements_ (AA): bottom sheets must close without dragging, so add a close button. 3.3.7 _Redundant Entry_ (A): don't ask for passenger data twice. 3.3.8 _Accessible Authentication (Minimum)_ (AA): no puzzle CAPTCHA, and allow paste/autofill of OTPs. 2.4.13 _Focus Appearance_ (AAA, adopted as our target): at least a 2 px indicator with 3:1 change.
- **Combobox semantics** follow the WAI-ARIA APG pattern [R22]. See §3.3.
- **Memorable dates** (passenger date of birth) use three text fields, not a calendar. The GOV.UK Design System says date input is for dates users "already know" and sets `autocomplete="bday-day|bday-month|bday-year"` for WCAG 1.3.5 [R23].
- **India — dark patterns.** The CCPA (Central Consumer Protection Authority) notified the _Guidelines for Prevention and Regulation of Dark Patterns, 2023_ on **30 Nov 2023**. They list 13 specified patterns, including **false urgency**, **basket sneaking** and **drip pricing** [R20]. I read these through law-firm and Deloitte summaries; the gazette Annexure text itself was not retrieved (**verify wording before quoting in legal copy**).
- **India — fare display.** A Lok Sabha answer cites Rule 135(2) of the Aircraft Rules, 1937, which requires a single consolidated fare with its full break-up on airline websites. 2026 press reports say a successor framework (Bharatiya Vayuyan Niyam, 2026) keeps a break-up requirement [R24]. Both are **secondary** and apply to airlines, not necessarily to us. Even so, the safe design is the same: all-inclusive per-person total first, with the break-up one tap away.
- **India — networks and devices.** Ookla data reported by TelecomTalk puts India's _median_ mobile download speed at 131.77 Mbps (Aug 2025) [R25]. A median from Speedtest users hides the tail, which is congested festival-season networks, weak indoor coverage and data caps. The design constraint is the **device**, not the pipe. Alex Russell's 2024 analysis sets first-load budgets for P75 devices and networks: about **1.3 MiB** compressed for JS-heavy pages (about **650 KiB JS**), or about 730 KiB total with ≤ 365 KiB JS for a 3-second target [R26] (secondary snippets; verify on infrequently.org).
- **Fonts and Next.js (measured from source).** `next/font/google` downloads **all** subsets in Google's CSS and self-hosts them. The `subsets` option only controls which files get `<link rel=preload>` [R27][R28]. Unlisted subsets still load lazily through `unicode-range` when a page contains one of their characters. This is why `₹` matters (§2.4).

---

## 2. Foundations (tokens)

### 2.1 Design principles (FlyTogether's own)

1. **Honest by default.** Every number says what it is (estimate, quote, confirmed), where it came from, and when. No fake scarcity, no fake counts.
2. **One job per screen.** Each view has one primary action, and orange marks it.
3. **Calm confidence.** Navy ink, lots of white, few borders. Structure comes from spacing (cf. Linear [R3]).
4. **Built for Bharat's phones.** 360 px first, thumb-reachable actions, fast on a 2-4 GB RAM Android, readable in Hindi.
5. **Status is a story.** The 6-stage timeline is the product. Users should always know _what's happening, what's next, and what they must do_.

### 2.2 Colour

All ramps were generated in **OKLCH** with a shared lightness curve, then gamut-clamped to sRGB and spot-tuned so the text-safe thresholds fall on round steps. Ratios are WCAG 2.x contrast vs `#FFFFFF` **(measured)**.

#### Navy (brand ink), hue 262

| Step | Hex       | vs white | Use                                                |
| ---- | --------- | -------- | -------------------------------------------------- |
| 50   | `#F2F6FD` | 1.08     | tinted section background, estimate-badge fill     |
| 100  | `#E2EAF7` | 1.21     | selected row, hover fill                           |
| 200  | `#C7D5EE` | 1.48     | subtle border on tinted bg; muted text **on dark** |
| 300  | `#A3B8DF` | 2.00     | dark-surface secondary text                        |
| 400  | `#7692C7` | 3.13     | icons on light (≥3:1), chart only                  |
| 500  | `#5171AC` | 4.88     | text-safe (smallest text-safe navy)                |
| 600  | `#365692` | 7.23     | links, chart slot 1                                |
| 700  | `#26437A` | 9.69     | estimate-badge text, pressed states                |
| 800  | `#183060` | 12.88    | primary button hover                               |
| 900  | `#0F2248` | 15.64    | **default text**, primary button                   |
| 950  | `#061431` | 18.23    | display headings, footer background                |

#### Orange (accent: "marigold"), hue 36–60

| Step | Hex       | vs white | Allowed use                                                                                                                  |
| ---- | --------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 50   | `#FFF5ED` | 1.07     | fill only (saving callout bg)                                                                                                |
| 100  | `#FFE6D4` | 1.20     | fill only                                                                                                                    |
| 200  | `#FFCEAD` | 1.43     | fill only                                                                                                                    |
| 300  | `#FFA56D` | 1.93     | **on dark surfaces**: text/focus ring (8.08:1 on navy-900)                                                                   |
| 400  | `#F97C2F` | 2.64     | **decoration only** on light (illustration strokes, sparkle)                                                                 |
| 500  | `#E66003` | 3.48     | **fills/UI only**: progress bar, icons, large text ≥24 px (or ≥18.66 px bold). **Never small text, never under white text.** |
| 600  | `#C84B01` | 4.71     | **smallest text-safe orange**; accent-CTA fill with white text; focus ring                                                   |
| 700  | `#9F3501` | 7.04     | orange text in badges, accent-CTA hover                                                                                      |
| 800  | `#802603` | 9.56     | badge text on orange-100                                                                                                     |
| 900  | `#5E1D08` | 12.69    | rare                                                                                                                         |
| 950  | `#3E1308` | 16.14    | rare                                                                                                                         |

> **Rule:** orange text on white/light surfaces uses **600 or darker**. White text on orange uses **600 or darker** fills. `orange-500` and lighter carry no information that isn't also in text.

#### Gray (navy-tinted neutral), hue 258

| Step | Hex       | vs white | Use                                                     |
| ---- | --------- | -------- | ------------------------------------------------------- |
| 50   | `#F8F9FB` | 1.05     | page-alt background, table header                       |
| 100  | `#EEF0F3` | 1.14     | input fill (disabled), skeleton, progress track         |
| 200  | `#E0E3E7` | 1.29     | dividers, card borders (decorative)                     |
| 300  | `#CACED3` | 1.58     | strong dividers                                         |
| 400  | `#8E939A` | 3.09     | **input borders** (≥3:1, WCAG 1.4.11), disabled text    |
| 500  | `#6D737D` | 4.77     | tertiary text / placeholders (on white or gray-50 only) |
| 600  | `#525962` | 7.08     | **secondary text**                                      |
| 700  | `#3D444F` | 9.82     | strong secondary                                        |
| 800  | `#29313C` | 13.13    | —                                                       |
| 900  | `#171E29` | 16.74    | —                                                       |
| 950  | `#0A111B` | 18.94    | —                                                       |

#### Semantic ramps

| Step | success (h155)       | warning (h52–95)        | danger (h25)         | info (h245)          |
| ---- | -------------------- | ----------------------- | -------------------- | -------------------- |
| 50   | `#EAFCF0`            | `#FFF9E2`               | `#FFF4F3`            | `#F0F8FF`            |
| 100  | `#D2F6DD`            | `#FFF0C1`               | `#FFE4E1`            | `#DBEEFE`            |
| 200  | `#A9EBBF`            | `#FFDE8C`               | `#FFCBC5`            | `#B9DEFF`            |
| 300  | `#72D699`            | `#FDC43F`               | `#FFA098`            | `#86C5FA`            |
| 400  | `#3DBB75`            | `#EFA804`               | `#F86E68`            | `#48A7F1`            |
| 500  | `#0FA05C` (3.39)     | `#D68C05` (2.76)        | `#E64343` (4.00)     | `#008CDD` (3.62)     |
| 600  | `#02844B` (**4.77**) | `#B66C02` (4.09 ✗ text) | `#D0242D` (**5.29**) | `#0279BE` (**4.69**) |
| 700  | `#02703F` (6.19)     | `#925001` (**6.23**)    | `#AC1922` (7.20)     | `#02629C` (6.50)     |
| 800  | `#005830`            | `#753C03`               | `#88131A`            | `#004D7C`            |
| 900  | `#024122`            | `#592D08`               | `#641114`            | `#00385D`            |
| 950  | `#072A17`            | `#3B1E0A`               | `#420E0E`            | `#00253F`            |

Text-safe threshold on white: **600** for success/danger/info, **700** for warning (amber stays light by nature, as Stripe notes for yellow [R1]).

#### Pairing rule (measured over this palette)

- On **white / gray-50**: any step **≥ 600** is safe for body text in every ramp except warning (≥ 700). Navy is text-safe from 500.
- On **50-tint backgrounds** (badges/alerts): use **700** text (all pass ≥ 5.8:1) or 800.
- On **navy-900/950** dark sections: white, navy-200/300, orange-300/400 are all ≥ 6.9:1.

#### Contrast table for the pairs we actually ship **(measured)**

| Pair                                        | Hex (fg / bg)         | Ratio    | Verdict                                               |
| ------------------------------------------- | --------------------- | -------- | ----------------------------------------------------- |
| Body text navy-900 on white                 | `#0F2248` / `#FFFFFF` | 15.64    | AAA                                                   |
| Body text navy-900 on gray-50               | `#0F2248` / `#F8F9FB` | 14.85    | AAA                                                   |
| Display navy-950 on white                   | `#061431` / `#FFFFFF` | 18.23    | AAA                                                   |
| Secondary gray-600 on white                 | `#525962` / `#FFFFFF` | 7.08     | AAA                                                   |
| Secondary gray-600 on gray-100              | `#525962` / `#EEF0F3` | 6.21     | AA                                                    |
| Tertiary gray-500 on white                  | `#6D737D` / `#FFFFFF` | 4.77     | AA                                                    |
| Tertiary gray-500 on gray-50                | `#6D737D` / `#F8F9FB` | 4.53     | AA (just)                                             |
| Tertiary gray-500 on gray-100               | `#6D737D` / `#EEF0F3` | **4.18** | **fail for small text**: use gray-600 on gray-100     |
| Input border gray-400 vs white              | `#8E939A` / `#FFFFFF` | 3.09     | passes 1.4.11 (3:1)                                   |
| Divider gray-200 vs white                   | `#E0E3E7` / `#FFFFFF` | 1.29     | decorative only, never the sole boundary of a control |
| Link navy-600 on white                      | `#365692` / `#FFFFFF` | 7.23     | AAA                                                   |
| Primary button white on navy-900            | `#FFFFFF` / `#0F2248` | 15.64    | AAA                                                   |
| Primary hover white on navy-800             | `#FFFFFF` / `#183060` | 12.88    | AAA                                                   |
| **Accent CTA white on orange-600**          | `#FFFFFF` / `#C84B01` | **4.71** | AA                                                    |
| Accent CTA hover white on orange-700        | `#FFFFFF` / `#9F3501` | 7.04     | AAA                                                   |
| White on orange-500                         | `#FFFFFF` / `#E66003` | **3.48** | **FAIL for normal text**: never do this               |
| Orange-600 text on white                    | `#C84B01` / `#FFFFFF` | 4.71     | AA                                                    |
| Orange-700 text on orange-50 (saving badge) | `#9F3501` / `#FFF5ED` | 6.55     | AA                                                    |
| Orange-500 progress fill vs white           | `#E66003` / `#FFFFFF` | 3.48     | ≥3:1 non-text                                         |
| Orange-500 fill vs gray-100 track           | `#E66003` / `#EEF0F3` | 3.05     | ≥3:1 non-text                                         |
| Estimate badge navy-700 on navy-50          | `#26437A` / `#F2F6FD` | 8.94     | AAA                                                   |
| Success-700 on success-50                   | `#02703F` / `#EAFCF0` | 5.80     | AA                                                    |
| Warning-800 on warning-50                   | `#753C03` / `#FFF9E2` | 8.28     | AAA                                                   |
| Danger-700 on danger-50                     | `#AC1922` / `#FFF4F3` | 6.68     | AA                                                    |
| Danger button white on danger-600           | `#FFFFFF` / `#D0242D` | 5.29     | AA                                                    |
| Info-700 on info-50                         | `#02629C` / `#F0F8FF` | 6.06     | AA                                                    |
| Dark: navy-200 on navy-900                  | `#C7D5EE` / `#0F2248` | 10.56    | AAA                                                   |
| Dark: orange-300 on navy-900                | `#FFA56D` / `#0F2248` | 8.08     | AAA                                                   |
| Dark: orange-400 on navy-950                | `#F97C2F` / `#061431` | 6.90     | AA                                                    |
| Focus ring orange-600 vs white              | `#C84B01` / `#FFFFFF` | 4.71     | ≥3:1 (2.4.13)                                         |
| Focus ring orange-300 vs navy-900           | `#FFA56D` / `#0F2248` | 8.08     | ≥3:1                                                  |

#### Chart palette (admin only), validated

Categorical, **max 4 series**, fixed order, never cycled. Anything beyond 4 folds into "Other". Validated with the dataviz six-check validator on white **(measured)**: all 4 inside the lightness band, chroma ≥ 0.10, worst adjacent CVD ΔE 10.5, normal-vision ΔE ≥ 21.5, all ≥ 3:1 on white. The first 3 slots also pass the all-pairs test (worst protan ΔE 14.8).
`chart-1 #365692` (navy-600) · `chart-2 #E66003` (orange-500) · `chart-3 #029393` (teal) · `chart-4 #8656B7` (violet, **charts only**, never brand).

- Sequential (magnitude) = navy 100→700. Ordinal (funnel stages) = navy ramp, light→dark by stage.
- Status colours (success/warning/danger) are **reserved**: never a series colour, and always shipped with icon + label.
- Text in charts uses text tokens (gray-600 labels, navy-900 values), never the series colour. One y-axis only. Ship a table view for every chart.

### 2.3 Typography

#### Recommendation: Plus Jakarta Sans (display) + Inter (text)

| Role                                              | Family                                                                           | Why                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Display**: H1–H3, hero, big prices, stat values | **Plus Jakarta Sans** (Tokotype, OFL, variable wght 200–800)                     | Has more personality than Inter at large sizes: open, slightly geometric, friendly, which suits a consumer travel brand. Tight at 700–800 weight for headlines. Has `₹` and `tnum` **(measured)**. Small files: latin 27 KiB + latin-ext 21 KiB **(measured)**. It is not used by any of the reference brands studied, so it helps us look distinct. |
| **Text/UI**: body, labels, inputs, tables, admin  | **Inter** (Rasmus Andersson, OFL, variable wght 100–900; `opsz` 14–32 available) | Very legible at 12–16 px, has a large glyph set and `tnum` for aligned numerals. It is battle-tested in dense UIs, used by Linear for UI text [R2]. latin = 47 KiB without `opsz` **(measured)**.                                                                                                                                                    |
| **Hindi** (Devanagari)                            | **Noto Sans Devanagari** (Google, OFL, variable wght 100–900, wdth)              | Variable font, has `₹`, and matches Inter/Jakarta proportions acceptably. Devanagari file is 117 KiB **(measured)**, so load it **only** under `/hi`. Alternatives: **Mukta** (Ek Type, an Indian foundry; static weights, 97 KiB) or **Anek Devanagari** (variable, good for display).                                                              |

Alternatives considered **(measured facts, my judgement)**:

- **Geist** (Vercel, OFL): excellent and has `₹`, but it is strongly associated with Vercel/Next.js marketing sites, which would make us look like a developer-tool template.
- **Manrope** (OFL): lightest (latin 24 KiB, latin-ext 15 KiB), has `₹` and `tnum`. A good _single-family lean option_ if the font budget must shrink.
- **Instrument Sans** and **Onest**: **no `₹` glyph** in any subset **(measured)**. **Rejected** for a rupee-heavy product.
- **Bricolage Grotesque**: characterful, but 128 KiB latin with `opsz`/`wdth` axes and too quirky for a money product.
- **Hanken Grotesk**: no `₹` **(measured)**. Rejected.
- **Inter only, using its `opsz` display cut** (the Linear approach): valid, but the opsz build costs 71 KiB latin, and Inter-everywhere is a hallmark of the generic template look we want to avoid (§5).

#### Loading (Next.js)

```ts
// apps/web/app/fonts.ts
import { Inter, Plus_Jakarta_Sans, Noto_Sans_Devanagari } from 'next/font/google';

export const fontText = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
// latin-ext is preloaded because ₹ lives there (measured); 21 KiB.
export const fontDisplay = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jakarta',
  display: 'swap',
});
// Import ONLY in app/hi/layout.tsx so it is preloaded only on Hindi routes.
export const fontHindi = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  variable: '--font-deva',
  display: 'swap',
});
```

- `next/font` self-hosts files, so the browser makes no requests to Google [R27]. That also helps the nonce CSP in doc 03 (`font-src 'self'`).
- **Rupee rule:** all currency goes through `<Money>` (§3.15), which sets `font-family: var(--font-display)` and `font-variant-numeric: tabular-nums`. Inter's latin-ext (83 KiB) then never downloads. Never type a bare `₹` in Inter-styled copy. A lint rule can flag `₹` in JSX outside `<Money>`.

#### Type scale (16 px root; rem values)

| Token           | Size / line-height                            | Weight  | Tracking          | Family        | Use                                                               |
| --------------- | --------------------------------------------- | ------- | ----------------- | ------------- | ----------------------------------------------------------------- |
| `text-display`  | `clamp(2.25rem, 1.5rem + 3.2vw, 4rem)` / 1.05 | 800     | -0.03em           | display       | Hero H1 only                                                      |
| `text-h1`       | 2.25rem (36) / 2.625rem                       | 700     | -0.025em          | display       | Page titles                                                       |
| `text-h2`       | 1.75rem (28) / 2.25rem                        | 700     | -0.02em           | display       | Section titles                                                    |
| `text-h3`       | 1.375rem (22) / 1.875rem                      | 650     | -0.015em          | display       | Card titles, dialog titles                                        |
| `text-h4`       | 1.125rem (18) / 1.625rem                      | 600     | -0.01em           | display       | Sub-sections                                                      |
| `text-lg`       | 1.125rem (18) / 1.75rem                       | 400     | 0                 | text          | Lead paragraphs                                                   |
| `text-base`     | 1rem (16) / 1.5rem                            | 400     | 0                 | text          | Body, inputs (**16 px minimum in inputs**, which avoids iOS zoom) |
| `text-sm`       | 0.875rem (14) / 1.25rem                       | 400/500 | 0                 | text          | Secondary, table cells, buttons-sm                                |
| `text-xs`       | 0.75rem (12) / 1rem                           | 500     | 0.01em            | text          | Captions, badges. **Never smaller than 12 px.**                   |
| `text-overline` | 0.75rem / 1rem                                | 600     | 0.08em, uppercase | text          | Section eyebrows. Latin only, since Devanagari has no case.       |
| `text-price-xl` | 2.5rem (40) / 1                               | 800     | -0.02em           | display, tnum | Hero savings, group detail price                                  |
| `text-price-lg` | 1.75rem (28) / 1.1                            | 700     | -0.015em          | display, tnum | Card price                                                        |
| `text-stat`     | 2rem (32) / 1.1                               | 700     | -0.02em           | display, tnum | Admin KPI values                                                  |

Rules:

- Weight 650 works because Jakarta is variable. Mid weights look more premium than jumping 400→700.
- `font-feature-settings: "cv11"` (Inter single-storey a) is **not** used. We keep defaults so Hindi/English mixing stays neutral.
- Max line length 65ch for prose.
- **Devanagari:** `:lang(hi)` adds **+0.15** to line-height (matras sit above and below) and sets `letter-spacing: 0` (negative tracking hurts conjuncts and the shirorekha). Never `uppercase`. Allow 30–40% text expansion in buttons and tabs, so no fixed widths on text containers (design choice; the expansion figure is a common localisation heuristic, **UNVERIFIED** for Hindi specifically).

### 2.4 Font budget (measured, woff2)

| File                                     | KiB    | Loaded              |
| ---------------------------------------- | ------ | ------------------- |
| Inter latin (wght)                       | 47     | preload, all routes |
| Plus Jakarta Sans latin                  | 27     | preload, all routes |
| Plus Jakarta Sans latin-ext (contains ₹) | 21     | preload, all routes |
| Noto Sans Devanagari (devanagari)        | 117    | `/hi` routes only   |
| **Total English first load**             | **95** |                     |

### 2.5 Spacing, layout, breakpoints

- Base unit **4 px** (`--spacing: 0.25rem`, Tailwind default). Use the 4/8 rhythm: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128.
- **Section padding:** 48 px mobile / 80 px tablet / 112 px desktop vertical (`py-12 md:py-20 lg:py-28`).
- **Container:** `max-w-[75rem]` (1200 px) content, `px-4 sm:px-6 lg:px-8`. Prose `max-w-[42rem]`.
- **Grid:** 4 columns (mobile) / 8 (md) / 12 (lg), gutters 16 / 24 / 32.
- **Breakpoints:** Tailwind defaults (`sm 40rem`, `md 48rem`, `lg 64rem`, `xl 80rem`, `2xl 96rem`) [R29] plus `xs: 22.5rem` (360 px). **Test widths:** 360, 390, 768, 1024, 1280, 1440. Prefer container queries (`@container`, `@md:`) inside cards so the same group card works in a 3-up grid and in a single column [R29].
- **Control heights:** 36 (sm) / 44 (md, default) / 52 (lg, hero search). Mobile tap targets ≥ 44×44 px (design choice above WCAG's 24 px minimum [R21]; 44 pt is Apple's commonly cited minimum, **UNVERIFIED** in this session).
- **Safe areas:** fixed bottom UI uses `padding-bottom: max(12px, env(safe-area-inset-bottom))`.

### 2.6 Radii

`xs 4px` (chips inside inputs, chart bar ends) · `sm 6px` (badges) · `md 8px` (inputs, small buttons) · `lg 12px` (buttons, menus, toasts) · `xl 16px` (cards) · `2xl 20px` (hero search card, dialogs) · `3xl 28px` (bottom sheet top corners) · `full` (pills, avatars, progress bars).
Rule: nested radius = outer radius − padding (a 16 px card with 8 px padding holds 8 px-radius children).

### 2.7 Elevation (layered, navy-tinted; colour from navy-950 = `rgb(6 20 49)`)

| Token          | Value                                                                                                     | Use                        |
| -------------- | --------------------------------------------------------------------------------------------------------- | -------------------------- |
| `shadow-xs`    | `0 1px 2px rgb(6 20 49 / 0.06)`                                                                           | inputs, chips              |
| `shadow-sm`    | `0 1px 2px rgb(6 20 49 / 0.05), 0 1px 3px rgb(6 20 49 / 0.08)`                                            | resting cards              |
| `shadow-md`    | `0 1px 2px rgb(6 20 49 / 0.04), 0 4px 8px -2px rgb(6 20 49 / 0.08), 0 2px 4px -2px rgb(6 20 49 / 0.04)`   | hovered cards, dropdowns   |
| `shadow-lg`    | `0 2px 4px rgb(6 20 49 / 0.04), 0 12px 24px -6px rgb(6 20 49 / 0.10), 0 4px 8px -4px rgb(6 20 49 / 0.06)` | hero search card, popovers |
| `shadow-xl`    | `0 4px 8px rgb(6 20 49 / 0.04), 0 24px 48px -12px rgb(6 20 49 / 0.18)`                                    | dialogs, bottom sheets     |
| `shadow-focus` | none: focus uses `outline` (survives Windows forced-colors mode)                                          |                            |

Cards at rest use **border `gray-200` + `shadow-sm`**. On hover, the shadow rises to `md` and the card translates −1 px (`motion-safe` only). Don't stack shadows on nested cards.

### 2.8 Motion

| Token              | Value                            | Use                                             |
| ------------------ | -------------------------------- | ----------------------------------------------- |
| `--ft-dur-instant` | 80 ms                            | press feedback, checkbox                        |
| `--ft-dur-fast`    | 140 ms                           | hover, colour, small fades                      |
| `--ft-dur-base`    | 200 ms                           | dropdowns, toasts in, accordion                 |
| `--ft-dur-slow`    | 280 ms                           | dialog, bottom sheet enter                      |
| `--ft-dur-slower`  | 400 ms                           | progress-bar fill, timeline step complete       |
| `--ease-out`       | `cubic-bezier(0.22, 1, 0.36, 1)` | entering, expanding (most UI)                   |
| `--ease-in`        | `cubic-bezier(0.4, 0, 1, 1)`     | exiting (use ~70% of enter duration)            |
| `--ease-in-out`    | `cubic-bezier(0.65, 0, 0.35, 1)` | moving on-screen elements, swap-cities rotation |

Rules:

- Animate **only `transform` and `opacity`** (cheap on low-end GPUs). Never animate `width/height/top/box-shadow` on lists. Card hover can switch the shadow token instantly and animate translate only.
- `prefers-reduced-motion: reduce` turns movement into opacity crossfades ≤ 120 ms, stops count-up numbers (show the final value), and stops skeleton shimmer (static gray). Use Tailwind `motion-safe:` / `motion-reduce:` variants. Global fallback is in §6.
- No parallax, no scroll-jacking, no auto-advancing carousels.
- Motion explains state change (Airbnb's "Conversational" principle [R5]), e.g. the progress bar fills when someone joins and the timeline step ticks when a quote arrives. It is never ambient decoration.

### 2.9 Focus, states, z-index

- **Focus ring:** `outline: 2px solid var(--color-orange-600); outline-offset: 2px;` on light surfaces, and `outline-color: var(--color-orange-300)` inside `.surface-dark`. Contrast is 4.71:1 / 8.08:1 **(measured)**. Apply via `:focus-visible` only.
- **Sticky UI vs focus (WCAG 2.4.11):** set `scroll-padding-top: 72px` and `scroll-padding-bottom: 88px` on `html` so focused fields never hide under the header or the bottom bar.
- **States:** hover = one step darker fill, or `gray-50` row tint. Pressed = two steps darker plus `scale(0.98)` (motion-safe). Disabled = `gray-100` fill, `gray-400` text, `cursor: not-allowed`, and a tooltip saying _why_. Loading = spinner replaces the icon, the label stays, and `aria-busy="true"`.
- **z-index:** `base 0 · sticky 20 · header 30 · dropdown 40 · bottom-nav 45 · sheet/dialog 50 · toast 60`.

---

## 3. Component specs

Each spec lists anatomy → tokens → behaviour → accessibility. "Accent" means orange-600.

### 3.1 Navbar

- **Desktop (≥ lg):** height 64 px, white background, `border-b` gray-200 **only after 8 px of scroll** (structure felt, not seen). Left: wordmark (navy-950 text + a small orange mark; logo TBD, original). Centre-left links in `text-sm` 500 gray-700 (Explore routes, How it works, FAQ), active link navy-900 with a 2 px orange-600 underline offset 6 px. Right: language switch (`EN | हिं`), "Sign in" (ghost), "Start a group" (secondary). **No accent button in the navbar**, because the hero owns the accent.
- **Signed-in:** bell icon with unread count badge (navy-900 pill, white `text-xs`), avatar menu.
- **Mobile:** 56 px. Wordmark left, bell + avatar/"Sign in" right. Primary navigation moves to the bottom nav (§3.17). No hamburger for core destinations.
- No `backdrop-filter` blur (costly on low-end GPUs, and part of the glass cliché). Use solid white.
- A11y: `<header>` + `<nav aria-label="Primary">`, a skip link "Skip to content" as the first focusable element, `aria-current="page"` on the active link.

### 3.2 Hero with search card

- **Layout:** left-aligned on desktop (not centred). Overline "Group fares for festival travel" (orange-700). H1 `text-display` navy-950 on two lines, "Go Home for the Festivals. / Not Broke." Lead `text-lg` gray-600, one sentence explaining pooling plus "you only pay after you see the airline's quote" (only if that matches the real flow). Tagline "Together We Fly. Together We Save." appears as a small line under the search card or in the footer, **not** competing with the H1.
- **Search card:** white, `rounded-2xl`, `shadow-lg`, `border` gray-200, padding 8 px around fields.
  - Desktop: one horizontal bar, height 72 px. Segments: **From** | ⇄ swap | **To** | **Date** | **Travellers** | accent button "Find my group" (52 px, `rounded-xl`). Segments are separated by 1 px gray-200 vertical dividers. Each segment has a label (`text-xs` 600 gray-600) above its value (`text-base` 600 navy-900), with placeholders in gray-500.
  - Mobile: stacked card. From/To in one block with a circular swap button (36 px, white, gray-300 border) sitting **on** the divider at the right edge. Then the Date row, then the Travellers row, each 56 px. The full-width accent button is 52 px. Each tap opens a bottom sheet (§3.17).
- **Background:** white with a faint navy-50 band behind the bottom half of the card, plus an optional subtle line illustration of a route arc in navy-200 (original SVG, ≤ 4 KiB). No photos, no gradient mesh.
- **Trust row** under the card (`text-sm` gray-600, inline icons in navy-600): "No payment to join" · "Prices shown as estimates until an airline quotes" · "Cancel before confirmation". Show only statements that are true for the product.

### 3.3 City combobox (From / To)

- **Pattern:** WAI-ARIA editable combobox with listbox popup, `aria-autocomplete="list"` [R22].
- **Option anatomy (56 px row):** left, a 40×40 rounded-lg navy-50 tile holding the **IATA code** (`text-sm` 700 navy-800, e.g. `PAT`). Middle, **city** (`text-base` 600 navy-900) "Patna" with airport name on the second line (`text-sm` gray-600) "Jay Prakash Narayan Intl" (verify names against an official airport list). Right, state/region (`text-xs` gray-500).
- **Matching:** city name, IATA code, airport name, common alternates (Bombay/Mumbai, Calcutta/Kolkata, Bengaluru/Bangalore, Gurgaon≈Delhi), and Hindi script (`पटना`). Highlight the matched substring in 600 weight, not colour.
- **Empty query** shows "Recent" (from localStorage) then "Popular festival routes" (from real data only).
- **No result:** "We don't serve '{query}' yet. Try a nearby airport." plus a "Request this city" link. Never a blank list.
- **Keyboard:** ↓/↑ move `aria-activedescendant`, Enter selects, Esc closes and keeps the previous value, Alt+↓ opens [R22]. The list announces a count via a polite live region ("6 airports").
- **Validation:** From ≠ To (inline error under the field: "Choose a different city from 'From'"). Swap animates a 180° icon rotation (`ease-in-out`, 200 ms, motion-safe).
- **Mobile:** opens a full-height sheet with the input auto-focused at the top, results below, keyboard up. Close (×) and back both dismiss.

### 3.4 Date input (travel date)

- **Desktop:** popover with **two months side by side**. **Mobile:** full-height sheet with **vertically scrolling months**.
- Day cell 44×44 px (≥ 40 on very small screens), `rounded-full` selected state navy-900 with white text, today ring gray-300. Past dates disabled (gray-400, strikethrough not needed).
- **Group indicator:** a 6 px orange-500 dot under dates where an open group exists for the chosen route. The legend "• Groups forming" sits at the top. This is our honest equivalent of the price calendar (§1.6, §1.7). Never show prices in cells unless they are real and dated.
- **Festival markers:** small `text-xs` label under the month header ("Diwali", "Chhath", "Durga Puja", "Eid", "Pongal", "Christmas"). **Dates must come from an official holiday list per year (e.g., the Government of India's gazetted holiday list), stored as data. Never hard-coded from memory.** Lunar festival dates shift each year and also vary regionally.
- **Flexibility toggle:** segmented control "Exact date · ±1 day · ±3 days" (helps pooling).
- **Display format:** `Intl.DateTimeFormat('en-IN', { weekday:'short', day:'numeric', month:'short', timeZone:'Asia/Kolkata' })` gives **"Tue, 27 Oct"** for 27 Oct 2026 **(measured)**. Note that 27 Oct is a _Tuesday_ in 2026, and the brief's "Mon, 27 Oct" is the 2025 weekday, so always compute and never hand-type. Hindi: `hi-IN` gives "मंगल, 27 अक्टू॰" **(measured)**. Times use the 24 h format "14:05" in data-dense views, and `en-IN` 12 h "2:05 pm" in prose **(measured output: "10:00 am")**. Always label the timezone as **IST** next to deadlines.
- Year is shown only when not the current year. Never use numeric `27/10` alone, because DD/MM vs MM/DD is ambiguous for NRI users.
- A11y: grid semantics (`role="grid"`), arrow-key navigation, PageUp/PageDown for months, and each cell's `aria-label="Tuesday, 27 October 2026, groups forming"`. Provide a typed-input fallback ("Type a date") for screen-reader and power users.
- **Date of birth** (passenger details) is **not** this component. It uses three numeric fields (DD / MM / YYYY), `inputmode="numeric"` and `autocomplete="bday-*"` [R23].

### 3.5 Passenger stepper

- Row: label ("Adults", with hint "12+ yrs") + `−` [count] `+`. Buttons are 40×40 px circles with a 1 px gray-400 border and navy-900 icon. Disabled at min/max (min 1 adult; max set per group seat cap, e.g. 9, which is a business rule to confirm).
- The count is `text-lg` 600 tabular. It is an `<output>` with `aria-live="polite"` and buttons labelled "Remove one adult" / "Add one adult".
- Children/infants rows appear only if the business supports them. Infant ≤ adults (error inline).
- The summary in the search field reads "2 travellers", or "2 adults, 1 child".

### 3.6 Buttons

| Variant       | Fill / text / border                | Hover                         | Use                                                               |
| ------------- | ----------------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| **Accent**    | orange-600 / white / none           | orange-700                    | **One per view**: Find my group, Join this group, Confirm my seat |
| **Primary**   | navy-900 / white / none             | navy-800                      | Default strong action                                             |
| **Secondary** | white / navy-900 / 1 px gray-300    | gray-50 fill, border gray-400 | Second choice, "Start a group"                                    |
| **Ghost**     | transparent / navy-800              | gray-100 fill                 | Tertiary, toolbar, "Sign in"                                      |
| **Link**      | — / navy-600, underline offset 3 px | navy-800                      | Inline                                                            |
| **Danger**    | danger-600 / white                  | danger-700                    | Destructive (admin), always behind confirmation                   |

- Sizes: sm 36 px (`text-sm`, px-3), **md 44 px** (`text-sm`/`text-base` 600, px-4), lg 52 px (`text-base` 600, px-6). Radius `lg` (12 px). Icon 20 px with gap 8 px.
- Labels are verbs that describe the outcome ("Join group, ₹0 now"), never "Submit" or "Click here".
- Loading keeps the width (no layout shift) and adds a spinner. A double-submit guard is required.

### 3.7 Group card (the core component)

```
┌───────────────────────────────────────────────┐
│ DEL ──✈── PAT                [Gathering ●]    │ ← route line + status pill
│ Delhi → Patna · Tue, 27 Oct · ±1 day          │
│                                               │
│ 18 of 30 travellers  ▓▓▓▓▓▓▓▓▓░░░░░  min 20   │ ← progress + min marker
│ 2 more to reach minimum group size            │
│                                               │
│ Solo fare (typical)   ₹7,850  [Estimate ⓘ]    │
│ Group target          ₹6,200  [Estimate ⓘ]    │
│ You could save ~₹1,650 / person               │ ← orange-700 on orange-50 chip
│                                               │
│ ⏱ Pool closes in 3d 4h · Fri, 16 Oct, 23:59 IST│
│ [ View group ]                 [ Join group ] │
└───────────────────────────────────────────────┘
```

- **Container:** white, `rounded-xl`, border gray-200, `shadow-sm` → `shadow-md` on hover. Padding 20 px (mobile 16). The whole card is clickable via a stretched link on the title, and the inner buttons remain separate targets (≥ 24 px spacing, WCAG 2.5.8).
- **Route line:** IATA codes in display 700 `text-h3` navy-950, with a dashed connector in gray-300 and a small plane glyph in navy-400. City names and date in `text-sm` gray-600.
- **Progress bar:** 8 px track gray-100 `rounded-full`, fill orange-500, **min-size marker** as a 2 px navy-900 tick with a "min 20" label. When the minimum is reached the fill switches to success-500 and the label reads "Minimum reached". Fill animates width via `transform: scaleX` (motion-safe, `--ft-dur-slower`). `role="progressbar"` with `aria-valuenow/min/max` and `aria-valuetext="18 of 30 travellers; minimum 20"`. **The text line is always present; the bar is supplementary.**
- **Fare comparison:** a two-row definition list (`<dl>`), labels `text-sm` gray-600 and amounts via `<Money size="lg">`, all **per person, all-inclusive**. The "Estimate" badge (§3.8) sits beside every non-quoted number. The savings chip appears only when both numbers exist and the saving > 0. Copy: "You could save ~₹1,650 / person (estimate)". **Never** "You will save".
- **Countdown:** `text-sm` 500 navy-800 with a clock icon. It shows relative ("3d 4h") **and** absolute ("Fri, 16 Oct, 23:59 IST"). Under 24 h it turns warning-700 with "Closes today 23:59 IST". It never ticks seconds on cards (avoids re-renders and anxiety). It reflects the **real** server deadline, and after expiry the card shows "Pool closed".
- **States:** Gathering / Minimum reached / Quote requested / Quote received (price row switches to "Airline quote ₹6,480" with a success badge) / Confirming / Booked / Closed-unsuccessful (muted, with "Get notified for next group").
- **Skeleton:** same layout in gray-100 blocks, no shimmer under reduced motion.

### 3.8 Badges and pills

- **Estimate badge:** `text-xs` 600, navy-700 on navy-50, 1 px navy-200 border, `rounded-sm`, with an ⓘ icon. Tapping opens a popover: "How we estimate: median of N one-way economy fares seen for DEL→PAT on {date range}, checked {date}. Airlines set the final group fare, which may be higher or lower." Only claim what the data pipeline actually does.
- **Quote badge:** success-700 on success-50, label "Airline quote · valid till Thu, 15 Oct, 14:00 IST".
- **Status pill** (per stage, always icon + text): Gathering = navy-700/navy-50 · Minimum reached = success-700/success-50 · Requesting quotes = info-700/info-50 · Quote received = success-700/success-50 with a check · Passenger confirmation = warning-800/warning-50 ("Action needed" when the user must act) · Booking confirmed = white on success-700 · Closed = gray-600/gray-100.

### 3.9 Status timeline (6 stages)

Stages: **1 Gathering Travellers → 2 Minimum Group Size Reached → 3 Requesting Airline Quotes → 4 Quote Received → 5 Passenger Confirmation → 6 Booking Confirmed.**

- **Desktop/tablet (≥ md):** horizontal. Six 28 px nodes joined by 2 px connectors, labels below (`text-sm` 600, two lines max), with timestamp/sub-copy `text-xs` gray-600 under the label.
- **Mobile:** vertical list. Node column on the left, connector line, label + description + timestamp on the right. The current step expands to show "What happens now" and "What you need to do".
- **Node states:** _complete_ = navy-900 fill, white check, connector navy-900. _Current_ = white fill, 2 px orange-600 ring, orange-600 inner dot, label navy-950 700, plus a `text-xs` "Now" tag. _Upcoming_ = white fill, gray-300 ring, label gray-600. _Blocked/failed_ (e.g. quote rejected, minimum not reached) = danger-600 ring with an × and an explanatory line.
- **Markup:** `<ol aria-label="Group progress">`, each `<li>` carries visually hidden text ("Completed", "Current step", "Not started"), and the current one has `aria-current="step"`.
- **Motion:** when a step completes, the connector fills left→right in 400 ms and the check scales in (motion-safe). With reduced motion it switches instantly.
- **Sub-copy examples** (truthful, editable by admin): (3) "We've sent your group's details to airlines. Quotes usually take 1–3 working days." **UNVERIFIED** duration, so use real ops data. (5) "Confirm your seat by Thu, 15 Oct, 14:00 IST, or your place is released."

### 3.10 Stat tiles (dashboard + admin)

Contract: **label** (sentence case, `text-sm` gray-600, no colon) · **value** (`text-stat`, display, tnum, auto-compact via `Intl.NumberFormat('en-IN', { notation:'compact', maximumFractionDigits:1 })`, which gives "12.5L", "84K" **(measured)**. Note that the default rounding gives "13L" for 12,50,000 **(measured)**, so always set `maximumFractionDigits: 1`) · optional **delta** (signed, "▲ 12% vs last 7 days", colour = direction × whether up is good, with an arrow icon so meaning isn't colour-only) · optional **sparkline** (12 points, gray-400 line, last point orange-500).
Tile: white, border gray-200, `rounded-xl`, padding 20, min-height 112. Grid: 2-up on mobile, 4-up on desktop. Money values use `<Money>`.

### 3.11 Tables (admin, passenger list)

- Header row: gray-50 fill, `text-xs` 600 uppercase-off (sentence case) gray-600, sticky (`top: 64px`). Rows 52 px (comfortable) / 40 px (compact toggle). Row dividers are gray-200 1 px, with no vertical lines. Hover fills gray-50, selected fills navy-50 with a 2 px navy-600 left bar.
- Numbers right-aligned, `tabular-nums`. Dates in "27 Oct, 14:05" format. Status uses the pill (§3.8). Progress is a mini bar (4 px) plus "18/30".
- Toolbar above: search, filter chips, column visibility, density, export. Bulk-action bar appears on selection.
- Mobile (< md): each row becomes a stacked card. Never horizontal-scroll the primary columns. Secondary columns go behind "Details".
- Empty: icon + one sentence + action ("No groups match these filters. Clear filters").
- A11y: real `<table>` with `<th scope>`, `aria-sort` on sortable headers, and a caption (can be visually hidden).

### 3.12 Toast

- Bottom-centre on mobile (above the bottom nav, 16 px gap), bottom-right on desktop. Width ≤ 420 px, `rounded-lg`, navy-950 fill with white text (high contrast and distinct from the page), `shadow-lg`. A left icon is tinted by type (on navy-950: success-400 7.43:1, warning-300 11.41:1, danger-300 9.32:1, info-300 9.88:1 **(measured)**). Optional single action ("Undo") in orange-300 and a close ×.
- Auto-dismiss 5 s for info/success. **Errors persist** until closed. Pause on hover/focus. `role="status"` (polite), or `role="alert"` for errors only. Max 3 stacked.
- Enter: translateY(8 px) + fade, 200 ms `ease-out`. Exit 140 ms.

### 3.13 Dialog

- Centred, `max-w-lg`, `rounded-2xl`, `shadow-xl`, padding 24. Scrim `rgb(6 20 49 / 0.48)`, no blur. Title `text-h3`, body `text-base` gray-700, actions right-aligned (primary right, cancel left of it). On mobile, a dialog becomes a bottom sheet.
- Use native `<dialog>` with `showModal()` (focus trap and Esc handled by the browser), return focus to the trigger, and set `aria-labelledby` and `aria-describedby`.
- Destructive confirmation names the object: "Release your seat on DEL→PAT, Tue 27 Oct?" Typed confirmation is only for admin bulk actions.

### 3.14 Inputs (general)

- 44 px height, `rounded-md`, 1 px gray-400 border, white fill, `text-base`. Label above (`text-sm` 600 navy-900), hint below (`text-sm` gray-600), error below in danger-700 with an icon, and the border turns danger-600. Never placeholder-as-label.
- Phone: fixed "+91" prefix segment, `inputmode="tel"`, `autocomplete="tel-national"`, accepts spaces and dashes and normalises to 10 digits.
- OTP: one input (not six boxes; supports paste and autofill), `inputmode="numeric"`, `autocomplete="one-time-code"`, with a resend timer showing real seconds and a "Resend" ghost button (WCAG 3.3.8: paste allowed, no puzzle) [R21].
- Name as on government ID, with a hint: "Exactly as on your Aadhaar/passport/ID used at the airport". Keep requirement wording aligned with the airline's real rule.

### 3.15 Money (formatting component)

```ts
const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
inr.format(1234567); // "₹12,34,567"  (measured, lakh grouping)
inr.format(4599); // "₹4,599"
```

- Amounts are stored as integer **paise** (doc 03). Display rounds to whole rupees _only_ for estimates. Quotes and payments show exact paise if non-zero.
- Always state the unit: "/ person" or "total for 2". Group totals use lakh/crore grouping. The compact form ("₹12.5L") appears only in admin KPIs.
- Hindi locale keeps Latin digits (`hi-IN` → "₹12,34,567") **(measured)**. Don't switch to Devanagari numerals.
- Component props: `amount` (paise), `kind: 'estimate' | 'quote' | 'paid'`, `per: 'person' | 'total'`, `size`. `kind='estimate'` automatically renders the Estimate badge, so estimates can't appear unlabelled.

### 3.16 Notifications item

Row: 40 px icon tile (tinted by event type) + title (`text-sm` 600) + body (`text-sm` gray-600, 2 lines) + timestamp (`Intl.RelativeTimeFormat('en-IN')` "yesterday" **(measured)**, absolute on hover/long-press). Unread = 8 px orange-600 dot + navy-50 background. The whole row links to the relevant group stage.

### 3.17 Mobile bottom nav and bottom sheet

- **Bottom nav** (< md, signed-in and signed-out): 4 items, **Explore · My groups · Alerts · Profile**. 64 px tall plus safe-area. Icon 24 px over a `text-xs` 600 label (labels are always visible). Active item navy-900 with a 3 px orange-600 top indicator, inactive gray-500. White fill, top border gray-200. Hide on scroll-down and show on scroll-up only if it doesn't fight the sticky action bar. On group detail, the nav is replaced by the action bar.
- **Bottom sheet:** `rounded-t-3xl`, white, `shadow-xl`, scrim as in the dialog. A 36×4 px gray-300 grabber at the top. Heights: _auto_ (filters, stepper), _full_ (city search, calendar). It always has a visible **Close ×** and a primary "Done" at the bottom (WCAG 2.5.7: drag-to-dismiss is optional, never required) [R21]. Built on `<dialog>`, it has a focus trap and returns focus to the trigger. Enter: translateY(100%)→0, 280 ms `ease-out`. Reduced motion: fade only. Never stack sheets: navigate _within_ one sheet instead.
- **Sticky action bar** (group detail, create flow): white, top border, `shadow` upward, height 72 + safe-area. Left shows price and an estimate tag, right the accent button.

### 3.18 Footer

- navy-950 background, `surface-dark` (focus ring orange-300). Top row: wordmark + tagline **"Together We Fly. Together We Save."** in navy-200. Four link columns (Product, Company, Help, Legal) in `text-sm` navy-200, hover white. Bottom: © line, the language switch, and the pricing disclosure "Fares shown are estimates until an airline quote is received. Group fares are set by airlines and can be higher or lower than individual fares." Add the grievance-officer/contact details that Indian e-commerce rules may require (**verify with counsel**; I did not check the Consumer Protection (E-Commerce) Rules, 2020 text in this session).

### 3.19 Empty, loading, error states (system-wide)

- **Empty:** one simple line icon (navy-300 strokes, original), a headline saying what's missing, one sentence on why, and **one action**. Example: "No group for DEL→PAT on Tue, 27 Oct yet. Start one and we'll notify you as people join." [Start a group] + "or see groups on nearby dates" (chips for real ±3-day matches).
- **Loading:** skeletons matching the final layout, and stale-while-revalidate for lists. Show cached data immediately with "Updated 2 min ago".
- **Offline / slow:** a top banner "You're offline. Showing saved groups." Disable join actions with an explanation. Form drafts are saved locally (create-group flow).
- **Error:** say what happened and what to do, with a retry button and a reference id. Never a blank page or a raw stack trace.

---

## 4. Page-by-page layout guidance

### 4.1 Landing (`/`)

1. **Navbar** (§3.1).
2. **Hero + search** (§3.2). Above the fold on 360×640 shows the H1 (2–3 lines), lead, and the search card's first field. The accent CTA is reachable with one scroll at most.
3. **Live routes** ("Groups forming now"): 3-up grid on desktop, horizontal scroll-snap row on mobile (cards 85% width so the next card peeks). **Real data only.** If fewer than 3 groups exist, show what exists plus "Start the first group for your route". Never seed fake groups on production. A "Last updated" timestamp builds trust.
4. **How it works:** 4 steps in a horizontal row (desktop) or vertical numbered list (mobile): _Find or start a group_ → _Travellers join (free)_ → _We request airline group quotes_ → _You confirm and book only if the quote works for you_. Numbers in 32 px navy-50 circles with navy-900 digits. Link to the 6-stage explainer.
5. **Savings calculator:** two columns on desktop, inputs left (route, travellers stepper, "what you'd normally pay" prefilled from our estimate, editable) and result right. The result is a **range**, "Estimated saving: ₹900–₹2,100 per person", with assumptions listed underneath and a caveat in `text-sm` gray-600: "Group fares are not guaranteed to be lower than sale fares. This is an estimate, not a quote." If no route data exists, the calculator asks the user for both fares rather than inventing a discount percentage.
6. **Stories (demo):** if real testimonials don't exist yet, the section heading carries a visible **"Demo content: sample stories, not real customers"** label (warning-800 on warning-50 banner across the section). Use initials avatars, not stock faces. Hide behind a feature flag in production until real, consented testimonials exist.
7. **FAQ:** native `<details>/<summary>` accordion, max 8 questions, two columns on desktop. Topics: Is joining free? What if the minimum isn't reached? Who sets the fare? When do I pay? Can I cancel? Is my data shared with airlines? Which airlines?
8. **Final CTA band:** navy-950 surface, H2 white "Your family is waiting. Your fare can wait for the group.", accent button. One per page (excluding the hero).
9. **Footer** (§3.18).

### 4.2 Search results (`/groups?from=DEL&to=PAT&date=2026-10-27&pax=2`)

- **Summary bar** (sticky under the navbar): "DEL → PAT · Tue, 27 Oct · 2 travellers" with an Edit button. On mobile it is a compact pill that opens the search sheet.
- **Filter chips:** Exact date / ±3 days, Departure time window, Airline preference (if collected), Status (Gathering / Min reached / Quoted). On mobile, "Filters" opens a sheet.
- **Results:** a single-column list of group cards on mobile, a 2-column grid on lg. Sorted by: soonest deadline, closest to minimum, date proximity. Show the sort in a select.
- **Top-of-list helper:** "3 groups found. Join one, or start your own if none fits."
- **Empty state:** §3.19, plus "Notify me when a group starts" (email/WhatsApp opt-in, consent captured).

### 4.3 Group detail (`/groups/[id]`)

- **Desktop:** 12-col grid. Left 7–8 cols: route header (IATA large, cities, date, flexibility), **status timeline** (horizontal), "What happens next" callout (navy-50 panel), fare comparison with full **break-up** (base, taxes and fees, our service fee if any, total per person), group facts (travellers joined, minimum, max seats, created date), policies (cancellation, what happens if the minimum isn't reached, data sharing), and an FAQ excerpt. Right 4–5 cols: **sticky join card** (top 88 px) with price per person + Estimate badge, passenger stepper, deadline (relative + absolute IST), accent CTA "Join group, no payment now" (only if true), and fine print.
- **Mobile:** sections stack, the timeline is vertical, and a **sticky action bar** shows price + "Join".
- **Joined state:** the card becomes "You're in · 2 seats" with "Invite family" (Web Share API → WhatsApp) and "Leave group" (ghost, confirmation dialog).
- **Quote received state:** a quote panel with a success badge, validity countdown (absolute time), full break-up and conditions, and the user's required action ("Confirm by …") as the accent CTA.

### 4.4 Create group (`/groups/new`)

- 3-step wizard with a top step indicator ("Step 2 of 3"): **1 Route & date** (combobox, date + flexibility) → **2 Travellers & preferences** (stepper, preferred time window, notes) → **3 Review & publish** (summary card preview exactly as others will see it, publish button).
- Before step 1 completes, check for **existing open groups** on the same route/date and suggest joining instead (avoids fragmenting demand).
- Autosave the draft locally. Back never loses data. Validation inline on blur, plus a summary at the top on submit (error list with anchor links).
- Mobile: one question cluster per screen, with the action bar at the bottom.

### 4.5 Login / register (`/login`)

- Centred single card (max 400 px) on a gray-50 page with the wordmark above. Phone-first: "+91" phone → OTP → (new users) name + email (optional) + consent checkboxes **unticked by default** (no basket-sneaking of marketing consent [R20]). An email + OTP alternative is offered as a link.
- No CAPTCHA puzzles, OTP paste allowed (WCAG 3.3.8) [R21]. Rate-limit messaging is human: "Too many attempts. Try again at 14:32 IST."
- Legal line: "By continuing you agree to the Terms and Privacy Policy", with links. A privacy summary sits in plain language beneath.

### 4.6 User dashboard (`/me`)

- **Top:** greeting + "Next action" callout (the single most urgent thing, e.g. "Confirm your seat on DEL→PAT by Thu 15 Oct, 14:00 IST" with the accent CTA). If nothing is urgent, show "You're all set."
- **My groups:** cards with a **compact timeline** (6 dots + current label). Tabs: Active / Past.
- **Saved searches & alerts**, then **Profile & travellers** (saved co-passengers so names aren't retyped, WCAG 3.3.7 [R21]).
- Mobile: same order, single column, bottom nav.

### 4.7 Notifications (`/me/notifications`)

- Tabs: All · Action needed · Updates. List grouped by day ("Today", "Yesterday", "Earlier this week"). "Mark all read" ghost button. Per-channel preferences (in-app / email / WhatsApp / SMS) live in settings, with an explicit opt-in per channel.
- Empty: "No notifications yet. We'll tell you when your group moves to the next stage."

### 4.8 Admin dashboard (`/admin`)

- **Shell:** left sidebar 240 px (collapsible to 64 px icons) in gray-50, slightly dimmer than the content area (cf. Linear [R3]). Sections: Overview, Groups, Quotes, Passengers, Routes, Audit log, Settings. Top bar has global search (by group id, route, phone last-4) and an environment badge ("STAGING" in warning colours so it can't be confused with prod).
- **Overview:** a KPI row of 4–5 stat tiles (§3.10): Active groups · Travellers pooled (7 d) · Groups at minimum, awaiting quote · Quotes expiring < 24 h · Quote→booking conversion. Then charts:
  - _Travellers joined per day_: line, 1 series (chart-1), crosshair tooltip, 30-day window.
  - _Groups by stage_: horizontal bars with the **ordinal navy ramp** (stage 1 light → stage 6 dark), direct value labels.
  - _Top routes by demand_: bar, single series (chart-1), top 10 plus "Other".
  - Filters (date range, route) in one row above the charts. Every chart has "View as table".
- **Groups table:** columns are ID, Route, Date, Travellers (mini bar + n/max), Min, Stage pill, Deadline (absolute + relative, red when < 24 h), Quote status, Owner/assignee, Actions. Saved views ("Needs quote", "Expiring"). Row click opens a **detail drawer** (right panel 560 px) instead of navigating away.
- **Quote entry:** form in the drawer or a dedicated page. Fields: airline, flight numbers/times, fare per person **split into** base / taxes & fees / our fee, seats offered, **valid until** (datetime with IST shown explicitly), fare conditions (change/cancel), attachment (airline PDF). A live **"What travellers will see" preview** uses the real group card + quote panel. Publishing requires a confirm dialog summarising the per-person total and validity, and it is logged to the audit log with the admin's id. Amounts are entered in rupees and stored as paise. Validation: validity in the future, total = sum of parts.
- **Passenger list:** table per group with name as on ID, travellers per booking, contact (**masked by default**: "+91 98•••••210", reveal is click-to-show and logged), confirmation status, payment status. Export CSV only for a stage that needs it (e.g. sending names to the airline), with a reason prompt and an audit entry. Never show full ID numbers unless the airline requires them.

---

## 5. Anti-patterns to avoid ("generic AI website" look and trust-breakers)

**Visual clichés**

1. **Purple-to-blue (or any) gradient hero backgrounds**, gradient text on headlines, and "aurora" blobs. Our hero is white with navy ink. (Purple also collides with Akasa's palette [R19].)
2. **Glassmorphism everywhere:** frosted cards, `backdrop-filter: blur` navbars. It is expensive on low-end Android and lowers text contrast unpredictably. Allowed nowhere in MVP.
3. **Emoji as icons** (✈️🎉💰) in UI chrome, feature lists or buttons. Use one consistent line-icon set (e.g. Lucide, ISC licence, 1.75 px stroke, 20/24 px) and original route/plane glyphs.
4. **Centre-everything layouts.** Every section centred with identical icon-title-text triplets. Use left-aligned, asymmetric layouts with real content, and centre only the final CTA band.
5. **Meaningless stock illustrations/photos:** smiling-people-at-airport stock, 3D blob characters, generic globe renders. If imagery is needed, use simple original line drawings of _routes_, or real, licensed city photos _below_ the fold.
6. **Three-card "Features" grid with sparkle icons** ("Fast. Secure. Reliable."). Replace it with how-it-works steps tied to real stages.
7. **Inter + slate-gray + indigo-600 default Tailwind palette:** the default template look. We override the whole colour namespace (`--color-*: initial`).
8. **Oversized rounded-3xl everything plus heavy drop shadows.** Radii follow §2.6, shadows stay subtle (§2.7).
9. **Dark-mode-first neon** "tech" aesthetic. Our audience is families and students booking festival trips.
10. **Animated counters on fake numbers** ("10,000+ happy travellers") before they are true.

**Trust and ethics (India-specific dark patterns [R20])** 11. **False urgency:** fake "Only 2 seats left!" or "12 people viewing", and countdowns that reset. Every scarcity or deadline signal must be backed by data. 12. **Drip pricing:** showing a base fare first and adding fees later. Per-person all-inclusive estimate from the first card, break-up one tap away. 13. **Basket sneaking / pre-ticked boxes:** insurance, donations or marketing consent pre-selected. 14. **Confirm-shaming** ("No thanks, I like paying more"). Decline options are neutral. 15. **Saving claims without a basis**, e.g. "Save up to 40%!". Show a range with a stated basis, or nothing. 16. **Unlabelled demo content:** fake testimonials, fake live groups, fake airline logos. Airline names and logos appear only for real quotes, and logos only if permitted.

**Accessibility and performance** 17. Orange text below 600 or white text on orange-500 (§2.2). Placeholder-as-label. Colour-only status. Focus outlines removed. Tap targets under 24 px. 18. Autoplay hero video, Lottie on first paint, carousels, client-only rendering of the landing page, and multiple font families beyond the three budgeted.

---

## 6. Implementation: paste-ready tokens (`apps/web/app/globals.css`)

```css
@import 'tailwindcss';

/* ---------- Theme tokens (generate utilities) ---------- */
@theme {
  /* Reset Tailwind's default palette so only brand colours exist */
  --color-*: initial;
  --color-white: #ffffff;
  --color-black: #000000;
  --color-transparent: transparent;
  --color-current: currentColor;

  /* Navy (brand ink) */
  --color-navy-50: #f2f6fd;
  --color-navy-100: #e2eaf7;
  --color-navy-200: #c7d5ee;
  --color-navy-300: #a3b8df;
  --color-navy-400: #7692c7;
  --color-navy-500: #5171ac;
  --color-navy-600: #365692;
  --color-navy-700: #26437a;
  --color-navy-800: #183060;
  --color-navy-900: #0f2248;
  --color-navy-950: #061431;

  /* Orange (accent). Text-safe on white: 600+. 500 = fills/large text only. */
  --color-orange-50: #fff5ed;
  --color-orange-100: #ffe6d4;
  --color-orange-200: #ffcead;
  --color-orange-300: #ffa56d;
  --color-orange-400: #f97c2f;
  --color-orange-500: #e66003;
  --color-orange-600: #c84b01;
  --color-orange-700: #9f3501;
  --color-orange-800: #802603;
  --color-orange-900: #5e1d08;
  --color-orange-950: #3e1308;

  /* Gray (navy-tinted neutral) */
  --color-gray-50: #f8f9fb;
  --color-gray-100: #eef0f3;
  --color-gray-200: #e0e3e7;
  --color-gray-300: #caced3;
  --color-gray-400: #8e939a;
  --color-gray-500: #6d737d;
  --color-gray-600: #525962;
  --color-gray-700: #3d444f;
  --color-gray-800: #29313c;
  --color-gray-900: #171e29;
  --color-gray-950: #0a111b;

  /* Success */
  --color-success-50: #eafcf0;
  --color-success-100: #d2f6dd;
  --color-success-200: #a9ebbf;
  --color-success-300: #72d699;
  --color-success-400: #3dbb75;
  --color-success-500: #0fa05c;
  --color-success-600: #02844b;
  --color-success-700: #02703f;
  --color-success-800: #005830;
  --color-success-900: #024122;
  --color-success-950: #072a17;

  /* Warning (text-safe on white: 700+) */
  --color-warning-50: #fff9e2;
  --color-warning-100: #fff0c1;
  --color-warning-200: #ffde8c;
  --color-warning-300: #fdc43f;
  --color-warning-400: #efa804;
  --color-warning-500: #d68c05;
  --color-warning-600: #b66c02;
  --color-warning-700: #925001;
  --color-warning-800: #753c03;
  --color-warning-900: #592d08;
  --color-warning-950: #3b1e0a;

  /* Danger */
  --color-danger-50: #fff4f3;
  --color-danger-100: #ffe4e1;
  --color-danger-200: #ffcbc5;
  --color-danger-300: #ffa098;
  --color-danger-400: #f86e68;
  --color-danger-500: #e64343;
  --color-danger-600: #d0242d;
  --color-danger-700: #ac1922;
  --color-danger-800: #88131a;
  --color-danger-900: #641114;
  --color-danger-950: #420e0e;

  /* Info */
  --color-info-50: #f0f8ff;
  --color-info-100: #dbeefe;
  --color-info-200: #b9deff;
  --color-info-300: #86c5fa;
  --color-info-400: #48a7f1;
  --color-info-500: #008cdd;
  --color-info-600: #0279be;
  --color-info-700: #02629c;
  --color-info-800: #004d7c;
  --color-info-900: #00385d;
  --color-info-950: #00253f;

  /* Chart palette (admin only; max 4 series, fixed order) */
  --color-chart-1: #365692;
  --color-chart-2: #e66003;
  --color-chart-3: #029393;
  --color-chart-4: #8656b7;

  /* Type scale */
  --text-xs: 0.75rem;
  --text-xs--line-height: 1rem;
  --text-sm: 0.875rem;
  --text-sm--line-height: 1.25rem;
  --text-base: 1rem;
  --text-base--line-height: 1.5rem;
  --text-lg: 1.125rem;
  --text-lg--line-height: 1.75rem;
  --text-h4: 1.125rem;
  --text-h4--line-height: 1.625rem;
  --text-h4--letter-spacing: -0.01em;
  --text-h4--font-weight: 600;
  --text-h3: 1.375rem;
  --text-h3--line-height: 1.875rem;
  --text-h3--letter-spacing: -0.015em;
  --text-h3--font-weight: 650;
  --text-h2: 1.75rem;
  --text-h2--line-height: 2.25rem;
  --text-h2--letter-spacing: -0.02em;
  --text-h2--font-weight: 700;
  --text-h1: 2.25rem;
  --text-h1--line-height: 2.625rem;
  --text-h1--letter-spacing: -0.025em;
  --text-h1--font-weight: 700;
  --text-display: clamp(2.25rem, 1.5rem + 3.2vw, 4rem);
  --text-display--line-height: 1.05;
  --text-display--letter-spacing: -0.03em;
  --text-display--font-weight: 800;
  --text-price-lg: 1.75rem;
  --text-price-lg--line-height: 1.1;
  --text-price-lg--letter-spacing: -0.015em;
  --text-price-lg--font-weight: 700;
  --text-price-xl: 2.5rem;
  --text-price-xl--line-height: 1;
  --text-price-xl--letter-spacing: -0.02em;
  --text-price-xl--font-weight: 800;
  --text-stat: 2rem;
  --text-stat--line-height: 1.1;
  --text-stat--letter-spacing: -0.02em;
  --text-stat--font-weight: 700;

  /* Breakpoints (Tailwind defaults kept; xs added) */
  --breakpoint-xs: 22.5rem;

  /* Radii */
  --radius-xs: 4px;
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-2xl: 20px;
  --radius-3xl: 28px;

  /* Shadows (navy-950 tinted, layered) */
  --shadow-xs: 0 1px 2px rgb(6 20 49 / 0.06);
  --shadow-sm: 0 1px 2px rgb(6 20 49 / 0.05), 0 1px 3px rgb(6 20 49 / 0.08);
  --shadow-md:
    0 1px 2px rgb(6 20 49 / 0.04), 0 4px 8px -2px rgb(6 20 49 / 0.08),
    0 2px 4px -2px rgb(6 20 49 / 0.04);
  --shadow-lg:
    0 2px 4px rgb(6 20 49 / 0.04), 0 12px 24px -6px rgb(6 20 49 / 0.1),
    0 4px 8px -4px rgb(6 20 49 / 0.06);
  --shadow-xl: 0 4px 8px rgb(6 20 49 / 0.04), 0 24px 48px -12px rgb(6 20 49 / 0.18);
  --shadow-up: 0 -1px 0 rgb(6 20 49 / 0.06), 0 -8px 24px -12px rgb(6 20 49 / 0.12);

  /* Easing */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);

  /* Animations */
  --animate-fade-in: fade-in 200ms var(--ease-out) both;
  --animate-rise-in: rise-in 200ms var(--ease-out) both;
  --animate-sheet-up: sheet-up 280ms var(--ease-out) both;
  @keyframes fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes rise-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes sheet-up {
    from {
      transform: translateY(100%);
    }
    to {
      transform: none;
    }
  }
}

/* Font families reference next/font CSS variables -> must be inline */
@theme inline {
  --font-sans:
    var(--font-inter), ui-sans-serif, system-ui, 'Segoe UI', Roboto, var(--font-deva, sans-serif),
    sans-serif;
  --font-display:
    var(--font-jakarta), var(--font-inter), ui-sans-serif, system-ui, var(--font-deva, sans-serif),
    sans-serif;
  --font-hindi: var(--font-deva), var(--font-inter), sans-serif;

  /* Semantic aliases (utilities like bg-surface, text-ink, border-line) */
  --color-canvas: var(--ft-canvas);
  --color-surface: var(--ft-surface);
  --color-surface-muted: var(--ft-surface-muted);
  --color-ink: var(--ft-ink);
  --color-ink-strong: var(--ft-ink-strong);
  --color-ink-muted: var(--ft-ink-muted);
  --color-ink-subtle: var(--ft-ink-subtle);
  --color-line: var(--ft-line);
  --color-line-strong: var(--ft-line-strong);
  --color-accent: var(--ft-accent);
  --color-accent-hover: var(--ft-accent-hover);
  --color-accent-fill: var(--ft-accent-fill);
  --color-accent-soft: var(--ft-accent-soft);
  --color-accent-ink: var(--ft-accent-ink);
  --color-primary: var(--ft-primary);
  --color-primary-hover: var(--ft-primary-hover);
  --color-focus: var(--ft-focus);
}

/* ---------- Plain CSS variables (no utilities) ---------- */
:root {
  --ft-canvas: #ffffff;
  --ft-surface: #ffffff;
  --ft-surface-muted: #f8f9fb; /* gray-50 */
  --ft-ink-strong: #061431; /* navy-950: display */
  --ft-ink: #0f2248; /* navy-900: body */
  --ft-ink-muted: #525962; /* gray-600: secondary */
  --ft-ink-subtle: #6d737d; /* gray-500: tertiary (white/gray-50 only) */
  --ft-line: #e0e3e7; /* gray-200: decorative dividers */
  --ft-line-strong: #8e939a; /* gray-400: input borders (3.09:1) */
  --ft-primary: #0f2248; /* navy-900 */
  --ft-primary-hover: #183060; /* navy-800 */
  --ft-accent: #c84b01; /* orange-600: CTA fill + text-safe accent */
  --ft-accent-hover: #9f3501; /* orange-700 */
  --ft-accent-fill: #e66003; /* orange-500: bars/icons only */
  --ft-accent-soft: #fff5ed; /* orange-50 */
  --ft-accent-ink: #9f3501; /* orange-700: accent text on soft */
  --ft-focus: #c84b01; /* orange-600 */

  --ft-dur-instant: 80ms;
  --ft-dur-fast: 140ms;
  --ft-dur-base: 200ms;
  --ft-dur-slow: 280ms;
  --ft-dur-slower: 400ms;

  --ft-header-h: 64px;
  --ft-bottom-nav-h: 64px;
  --ft-z-sticky: 20;
  --ft-z-header: 30;
  --ft-z-dropdown: 40;
  --ft-z-bottom-nav: 45;
  --ft-z-overlay: 50;
  --ft-z-toast: 60;
}

.surface-dark {
  --ft-surface: #0f2248;
  --ft-ink-strong: #ffffff;
  --ft-ink: #ffffff;
  --ft-ink-muted: #c7d5ee; /* navy-200, 10.56:1 on navy-900 */
  --ft-ink-subtle: #a3b8df; /* navy-300, 7.80:1 */
  --ft-line: #26437a;
  --ft-accent-ink: #ffa56d; /* orange-300, 8.08:1 */
  --ft-focus: #ffa56d;
}

@layer base {
  html {
    color: var(--ft-ink);
    background: var(--ft-canvas);
    font-family: var(--font-sans);
    -webkit-text-size-adjust: 100%;
    text-rendering: optimizeLegibility;
    scroll-padding-top: calc(var(--ft-header-h) + 8px);
    scroll-padding-bottom: calc(var(--ft-bottom-nav-h) + 24px);
  }
  h1,
  h2,
  h3,
  h4,
  .font-display {
    font-family: var(--font-display);
    color: var(--ft-ink-strong);
  }
  :focus-visible {
    outline: 2px solid var(--ft-focus);
    outline-offset: 2px;
  }
  .tabular,
  [data-money] {
    font-variant-numeric: tabular-nums;
  }

  /* Devanagari: taller lines, no negative tracking, no uppercase */
  :lang(hi) {
    font-family: var(--font-hindi);
    line-height: 1.65;
    letter-spacing: 0 !important;
  }
  :lang(hi) :is(h1, h2, h3, h4) {
    line-height: 1.3;
  }
  :lang(hi) .uppercase {
    text-transform: none;
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
}
```

Notes on this block:

- `--color-*: initial` removes Tailwind's default palette [R30]. If any library expects `slate`/`zinc` utilities, add them back explicitly rather than dropping the reset.
- `@theme inline` is required when a token references another variable (fonts from `next/font`, semantic aliases) [R30].
- `--text-*--font-weight` and `--text-*--letter-spacing` are supported in v4 [R31]. Using `text-h2` therefore sets size, line-height, tracking and weight in one go.
- Tailwind has no duration theme namespace, so durations live in `:root` and are used as `duration-[var(--ft-dur-base)]`.

---

## 7. Sources

### 7.1 References

- R1 Stripe, "Designing accessible color systems", D. Koopersmith & W. Miner, 15 Oct 2019 — https://stripe.com/blog/accessible-color-systems
- R2 Linear, "How we redesigned the Linear UI (part II)", 28 Mar 2024 — https://linear.app/now/how-we-redesigned-the-linear-ui
- R3 Linear, "A calmer interface for a product in motion" (C. Aufmann, M. Heckel), 12 Mar 2026 — https://linear.app/now/behind-the-latest-design-refresh
- R4 Inter releases (v4.0 adds `opsz`; Inter Display as optical size) — https://github.com/rsms/inter/releases ; https://rsms.me/inter/
- R5 Airbnb DLS principles via Design Principles FTW (primary https://airbnb.design/building-a-visual-language/ was unreachable from this network) — https://www.designprinciplesftw.com/collections/airbnbs-design-principles
- R6 Airbnb Cereal (Dalton Maag, May 2018) — https://www.dezeen.com/2018/05/16/airbnb-new-scaleable-typeface-dalton-maag-design/ ; https://airbnb.design/working-type
- R7 Airbnb 2025 Summer Release — https://news.airbnb.com/product-releases/airbnb-2025-summer-release/ ; https://www.itsnicethat.com/articles/airbnb-app-redesign-140525
- R8 Bloomberg, "Big Tech Is Dealing Flat Design a Death Blow", 13 Jun 2025 — https://www.bloomberg.com/news/articles/2025-06-13/apple-airbnb-ditch-flat-app-icons-for-new-3d-ui-design
- R9 Google, "3 ways to find a great deal with Google Flights", J. Byers, 28 Aug 2023 — https://blog.google/products/travel/google-flights-find-deals/
- R10 Google Travel Help, finding cheap flights (Dates, Price graph, Tips) — https://support.google.com/travel/answer/7664728
- R11 KAYAK, "How does KAYAK Price Forecast work?" — https://www.kayak.com/c/help/pricing/how-does-kayak-price-forecast-work.62022.faq
- R12 Skyscanner Backpack (archived; Apache-2.0) — https://github.com/Skyscanner/backpack
- R13 Skyscanner Whole Month / Cheapest Month — https://www.skyscanner.ca/tips-and-inspiration/use-skyscanner-like-a-pro ; https://www.skyscanner.com.my/news/how-view-flight-prices-across-month-or-year-skyscanner
- R14 Cleartrip fare calendar FAQ — https://www.cleartrip.com/fare_calendar/faq.shtml
- R15 MakeMyTrip fare calendar (third-party descriptions) — https://www.grabon.in/indulge/featured/money-saving-tips-makemytrip-flight-ticket-booking/
- R16 ixigo Smart Lock / Price Lock — https://www.ixigo.com/smart-lock ; https://apps.apple.com/app/id418128294
- R17 MakeMyTrip Price Drop Protection (trade press) — https://www.mediainfoline.com/travel/makemytrips-newly-launched-price-drop-protection-refunds-flyers-if-fares-drop-after-booking
- R18 Cleartrip mobile (secondary) — https://skift.com/2012/08/09/indian-travel-agency-cleartrip-launches-ios-app-to-book-domestic-flights ; https://www.fonearena.com/blog/138688/cleartrip-gives-mobile-web-an-overhaul.html/amp
- R19 Akasa Air press release, Rising A identity — https://www.akasaair.com/news-room/akasa-press-releases/akasa-air-unveils-its-brand-identity-with-the-rising-a-symbol
- R20 CCPA Dark Patterns Guidelines 2023 (summaries; verify against gazette) — https://www2.deloitte.com/in/en/pages/tax/articles/tax-alert-the-guidelines-for-prevention-and-regulation-of-dark-patterns-2023.html ; https://jsalaw.com/wp-content/uploads/2023/12/JSA-Prism-Consumer-Protection-Guidelines-for-Prevention-and-Regulation-of-Dark-Patterns-20233-Final.pdf ; https://www.legal500.com/intelligence/india/consumer-protection/dark-patterns-in-india
- R21 W3C, What's new in WCAG 2.2 — https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/
- R22 WAI-ARIA APG, Combobox pattern — https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
- R23 GOV.UK Design System, Date input — https://design-system.service.gov.uk/components/date-input/
- R24 Airfare display rules (secondary) — Lok Sabha answer on Rule 135(2): https://eparlib.nic.in/bitstream/123456789/669526/1/23460.pdf (one of several eparlib answers returned; **verify the specific answer**) ; 2026 press: https://www.businesstoday.in/india/story/sky-high-airfares-new-regulations-give-government-power-to-cap-sudden-spikes-565009-2026-11-02
- R25 TelecomTalk on Ookla data, India median mobile 131.77 Mbps (Aug 2025) — https://telecomtalk.info/india-sees-median-mobile-download-speed-jump/1000114/
- R26 A. Russell, "The Performance Inequality Gap, 2024" — https://infrequently.org/ (2024 post; figures from snippets, verify)
- R27 Next.js, Font Optimization — https://nextjs.org/docs/app/getting-started/fonts ; API reference — https://nextjs.org/docs/app/api-reference/components/font
- R28 next.js source, `packages/font/src/google/find-font-files-in-css.ts` and `loader.ts` (all subsets downloaded; `subsets` = preload only) — https://github.com/vercel/next.js/tree/canary/packages/font/src/google
- R29 Tailwind CSS, Responsive design (breakpoints, container queries) — https://tailwindcss.com/docs/responsive-design
- R30 Tailwind CSS, Theme variables (`@theme`, `inline`, `initial`) — https://tailwindcss.com/docs/theme
- R31 Tailwind CSS, Font size (`--text-*--line-height/--letter-spacing/--font-weight`) — https://tailwindcss.com/docs/font-size
- R32 Google Fonts metadata (subsets, axes, designers) — https://fonts.google.com/metadata/fonts ; licences: https://github.com/google/fonts/tree/main/ofl (plusjakartasans, inter, notosansdevanagari, mukta, geist all under `ofl/`)

### 7.2 What I measured (reproducible)

- **Palette + contrast:** OKLCH → sRGB conversion with gamut clamp, WCAG 2.x relative-luminance ratios. Script logic: Python, OKLab matrices (Ottosson), luminance per WCAG. All ratios in §2.2 come from this.
- **Chart palette:** dataviz skill `validate_palette.js` on `#365692,#E66003,#029393,#8656B7` (light, surface #FFFFFF): all PASS; first three slots also pass `--pairs all`.
- **Fonts:** for each family, downloaded the Google Fonts CSS2 woff2 files and inspected `cmap` with fontTools 4.29. `₹` U+20B9 is present in latin-ext for Inter, Inter Tight, Plus Jakarta Sans, Geist, Manrope, DM Sans, Figtree, Schibsted Grotesk and Bricolage Grotesque, and in devanagari + latin-ext for Noto Sans, Noto Sans Devanagari, Mukta, Hind, Poppins and Anek Devanagari. It is **absent** in Instrument Sans, Onest and Hanken Grotesk. File sizes as listed in §2.4.
- **Formatting:** Node 20.20 `Intl`: `en-IN` currency "₹12,34,567"; `en-IN` date "Tue, 27 Oct" (2026); `hi-IN` "मंगल, 27 अक्टू॰"; compact "12.5L" with `maximumFractionDigits: 1` (default gives "13L"). ICU data differs slightly across Node/browser versions, so snapshot-test the formatters.
- **Versions checked today:** tailwindcss 4.3.5 (npm).
- **Token block compiles:** the §6 CSS was compiled with `@tailwindcss/cli@4.3.5` against a test page. It generated `bg-navy-900`, `text-h2` (size + line-height + tracking + weight), `text-display`, `bg-surface`, `text-ink`, `border-line`, `bg-accent`, `hover:bg-accent-hover`, `font-display`, `xs:flex`, `animate-sheet-up`, `motion-safe:animate-rise-in` and `bg-chart-3`. `bg-slate-500` was **not** generated, which confirms the palette reset works. A real browser render has not been checked yet.

### 7.3 Open items for the owner

1. Final logo/wordmark: original, and must avoid sunrise or ascending-"A" motifs (§1.8). Compare swatches against Akasa and IndiGo before sign-off.
2. Confirm the business rules shown in UI copy: is joining free, minimum and maximum group size per route, when payment happens, cancellation terms, and typical quote turnaround.
3. Source for festival dates (official holiday list per year) and the estimate methodology text behind the Estimate badge.
4. Legal review of the footer disclosures, grievance-officer details, and dark-pattern compliance wording.
5. Whether to ship Hindi at launch (adds the 117 KiB Devanagari font on `/hi` only) or only make the layout Hindi-ready.
