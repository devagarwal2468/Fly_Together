# 01 — Market, competitors, regulation and risks (FlyTogether India)

Research date: **2026-12-12**. Prepared for the Graphic Era TBI pitch. The MVP uses admin-entered quotes and has no airline API integration.

**How to read the source tags**
- **[F]**: I fetched the page or PDF and read it on 2026-12-12.
- **[S]**: I only saw a search-engine excerpt of the page. The page itself would not load from this network: goindigo.in, airindia.com and spicejet.com timed out or returned errors, and makemytrip.com timed out. Treat [S] as a lead, not as policy.
- **UNVERIFIED**: I could not confirm the claim from a primary source, or the sources conflict.

> Bottom line up front: no Indian airline publicly promises that a group fare is *cheaper*. Published group terms describe a **quote-based process with names locked once submitted, deposits or full payment, and group-PNR rules**. Air India explicitly treats 10+ passengers on the same flight as a group and penalises agents who split them into "hidden groups". FlyTogether's core hypothesis ("group quote < sum of individual fares, at festival peaks") is therefore **untested and must be tested before building more**.

---

## 1. How airline group bookings work in India (as published)

### 1.1 Per-airline summary

| Airline | Min group | How to request | Payment / deposit | Names | Name change | Cancellation / refund | Source status |
|---|---|---|---|---|---|---|---|
| **IndiGo** (66.2% share, Oct 2026) | **10** on the same date, flight and sector, per IndiGo group T&C. Other IndiGo pages say groups of ">9" or ">7", and "7 or more". **Conflicting** | Group request email reported as `grouprequest@goindigo.in` (UNVERIFIED) | Excerpts conflict: one says "100% payment is required at the time of booking", another says final names and balance are due **30 days** (or 21 days in another version) before departure | Final names 21–30 days before departure (conflicting excerpts) | "name changes are not permitted after names have been advised" | Not found in excerpts | [S] [advertise.goindigo.in/User/TermCondition](https://advertise.goindigo.in/User/TermCondition) (DNS failure on fetch); [S] [fare-rules](https://www.goindigo.in/travel-information/en/fare-rules.html); [S] [6E fares](https://www.goindigo.in/travel-information/en/6e-fares.html) |
| **Air India** | Economy **10**, Premium Economy **6**, Business **4** per departure. Must be "booked as a group PNR and not as individual PNRs". No mixed-cabin itineraries. Departures within 363 days | Group Booking form on the website; email `GROUPBOOKING@AIRINDIA.COM` (on US pages) | Page says only that advance deposits must be paid "within defined time limits". **No % published** | Not published | Not published | Not published | [S] [airindia.com group booking](https://www.airindia.com/in/en/book/group-ticket-booking.html) (timed out) |
| **Air India (agent policy)** | "Ten (10) or more passengers travelling in the same flight on the same dates to the same O&D irrespective of the booking class (RBD) as a group". Must be booked via the AI Group Desk | — | — | — | — | **"Hidden group"** (several individual PNRs from one agent): ADM of **US$10 per passenger segment**. Admin fee of 20% of the ADM value | [S] [General Booking Policies, Mar 2026 PDF](https://www.airindia.com/content/dam/air-india/pdfs/air-india-general-booking-policies-mar2026.pdf) |
| **Air India Express** | **10** on the same date, flight and sector | `in_groupdesk@airindiaexpress.com` | Booking is confirmed only "after full payment of Ticket Price" and issue of the itinerary | — | — | Questions go to the group desk | [S] [airindiaexpress.com/tnc](https://www.airindiaexpress.com/tnc) (fetch returned only the page heading, because the page is JS-rendered). Group page [airindiaexpress.com/book-and-manage/group-booking](https://www.airindiaexpress.com/book-and-manage/group-booking) was empty on fetch |
| **Akasa Air** | **No public group page found.** One transaction holds "up to nine (9) passengers". The **Family & Friends fare** is for 4–9 passengers on direct domestic flights. "Cancellations … only permitted if a minimum of four (04) people remain" | Contact centre or agents (agent portal exists: [agents.akasaair.com manual](https://agents.akasaair.com/docs/usermanual.pdf) [S]) | — | — | — | Conditions of Carriage: refunds on agent bookings are paid to the **agent**, who is responsible for passing them to the customer | [F] [FAQ](https://www.akasaair.com/customer-support/faq); [F] [F&F fare](https://www.akasaair.com/special-fares/family-and-friends-fare); [F] [Conditions of Carriage](https://www.akasaair.com/quick-links/conditions-of-carriage) |
| **SpiceJet** | FAQs: "Groups of over 6 passengers **may** be provided with consideration for special fares". Another FAQ says "over 10". **Conflicting** | Group desk at `groupdesk@spicejet.com`, 10:00–18:00 Mon–Sat; portal groups.spicejet.com | Not published officially | — | — | General terms of carriage apply | [S] [groups.spicejet.com](https://groups.spicejet.com/index.php?agentId=SG) (returned 404 on fetch); [S] [FAQ](https://classic.spicejet.com/FlightTticketBbookingFaq.aspx); [S] [discount FAQ](https://corporate.spicejet.com/AirTicketsDiscountFaq.aspx). F&F fare for 2–9 passengers [S] ([page](https://corporate.spicejet.com/familyandfriendoffer.aspx), TLS certificate expired) |

**Third-party agent claims. All UNVERIFIED and they contradict each other:** IndiGo deposit of "25–35%" with names due 7–14 days before travel ([airlinegroupbooking.com](https://airlinegroupbooking.com/indigo-group-booking-procedure)). Akasa deposit of "INR 3500 per passenger per sector … or 25% … whichever is higher" ([FareHawker](https://www.farehawker.com/group-booking-terms-and-conditions/Akasa-air.html)). SpiceJet deposit of "3000 (Domestic) … per passenger per sector or 25%", with 100% payment within 21 days of travel ([airlinegroupbooking.com](https://airlinegroupbooking.com/spicejet-group-booking-terms)). **Do not put these numbers in the product as facts.** Make them admin-configurable per quote.

### 1.2 Are group fares cheaper, or is the inventory just held?
- **No official page reviewed promises a discount.** SpiceJet says only that groups "may be provided with consideration for special fares" [S]. Air India's page title says "Special Group Travel Fares", but it publishes no discount [S]. The discount numbers come from agent marketing, for example "usually 5% to 25%" ([FareHawker](https://www.farehawker.com/group-booking.html), vendor claim, UNVERIFIED).
- **Why peaks are hard.** Airline revenue management judges a group request by its *displacement cost*: the higher-yield individual demand that the group's seats would push out ([McGill & van Ryzin, "Revenue Management: Research Overview and Prospects"](https://business.columbia.edu/sites/default/files-efs/pubfiles/3925/vanryzin_revenue.pdf)). On Diwali and Chhath flights that already sell out, displacement cost is high. A group quote may therefore be **no cheaper, or simply declined**. This is an inference from RM theory. Test it with real quotes.
- **What a group booking does give:** seats held at a fixed price before the names are known, plus a deposit-then-balance schedule. That fixed price is the value FlyTogether can credibly sell. A "cheaper fare" is not.

### 1.3 Airline-native substitutes (competition you can't ignore)
- **Akasa Family & Friends** (4–9 passengers) [F] and **SpiceJet Friends & Family** (2–9) [S] already give small-party discounts.
- **IndiGo Student fare:** "up to 10%" off the base fare plus 10 kg extra baggage, for ages 12+, booked at least 7 days ahead. The percentage conflicts across IndiGo pages (6%, 8%, 10%) [S] ([page](https://www.goindigo.in/add-on-services/student-discount.html)).

### 1.4 DGCA refund floor that applies to every booking
**CAR Section 3, Series M, Part II, "Refund of Airline Tickets"** (header dated Feb 2019) [F] ([dgca.gov.in PDF](https://www.dgca.gov.in/digigov-portal/Upload?flag=iframeAttachView&attachId=NEYrfyUarqXt9W7QigEe3Q%3D%3D&baseLocale=en_US)):
- 3(c): for tickets bought through an agent or portal, "onus of refund shall lie with the airlines as agents are their appointed representatives". Refund within **21 working days**.
- 3(d): statutory taxes and UDF/ADF/PSF must be refunded on cancellation or no-show, even on non-refundable fares.
- 3(e): a 48-hour "look-in" option. It is not available if domestic departure is less than 5 days from booking.
- 3(i): the cancellation charge may not exceed basic fare plus fuel surcharge. Agent charges are excluded only if "fully disclosed at the time of booking".
- 3(l): free name correction within 24 hours, but only for bookings made on the airline website.
- A newer revision with a 14-working-day agent refund timeline is reported by blogs only. **UNVERIFIED**.

---

## 2. Existing players

| Player | What it offers for groups (as found) | Source |
|---|---|---|
| **MakeMyTrip** | Set more than 9 passengers → group booking option → "SEND QUERY" → customer care calls back. Separate MICE/corporate desk (`mybusiness@makemytrip.com`) | [S] [promo page](https://www.makemytrip.com/promos/mmt-group-travel.html) (timed out); [S] [MICE page](https://www.makemytrip.com/offsites/mice.html) |
| **ixigo** | For "more than nine persons" fill a form; a representative "will call you within an hour". Article dated 24 Feb 2023 | [F] [ixigo article](https://www.ixigo.com/travel-stories/know-all-about-ixigos-group-booking-feature-2-story-1176204) |
| **Cleartrip** | "A maximum of 9 seats can be booked at one time". For more, you must "re–complete the booking". No group desk found | [F] [Cleartrip business FAQ](https://www.cleartrip.com/faq/forbusiness/flight/) |
| **Adani One** | Closest to FlyTogether's mechanics. For 10+ travellers: **25% "pay and hold"**, balance due up to **21 days** before departure, partial names allowed, remaining names due up to **7 days** before departure, all "subject to availability from airlines" | [S] [adanione.com group booking](https://adanione.com/flight-group-booking) (timed out) |
| **EaseMyTrip, Yatra** | No official consumer group page found. Yatra focuses on corporate travel ("Yatra for Business"). **UNVERIFIED** | Search only |
| **Akbar Travels** | Only a past airline promo was found ("Ugadi group" fares for 5–9 passengers). No general group process found | [S] [offer page](https://www.akbartravels.com/Offer/Ugadi-Group-Special-Offer-167) |
| **B2B group consolidators** (Fix Departures, FareHawker, AirRJ) | Group quotes for agents and organisers. Fix Departures: "Group fares need 10+ travellers". Admin prepares a "priced quote with fare, taxes, terms and validity". Wallet payment | [F] [fixdepartures.com](https://fixdepartures.com/); [S] [FareHawker](https://www.farehawker.com/group-booking.html) |
| **JetSmarter (US, private aviation)** | Shared charter seats, where a member creates a flight and others join. Faced many member lawsuits after it changed membership terms. Combined into Vista's XO in 2019 | [S] [Wikipedia](https://en.wikipedia.org/wiki/JetSmarter); [S] [NBC News](https://www.nbcnews.com/storyline/airplane-mode/jetsmarter-tried-be-uber-private-jets-now-it-faces-lawsuits-n956896) |
| **Flugy (vote-then-charter)** | Members vote on a destination and a charter runs only if enough people commit. Sources note it "requires a significant critical mass". Current status UNVERIFIED | [S] [PhocusWire](https://www.phocuswire.com/Startup-Stage-Flugy) |
| **Flightfox** | Started with crowdsourced fare-finding contests and later published "Why we abandoned crowdsourcing". Reasons not read | [S] [Wikipedia](https://en.wikipedia.org/wiki/Flightfox) |

**What I did not find:** any Indian consumer product that matches **unrelated individual travellers** on the same flight and date into one airline group request. The closest matches are Adani One (one organiser, one known group) and B2B consolidators (agents). The absence of such a product is a weak signal: it can mean an open gap, or it can mean airlines won't play.

**How FlyTogether could differ, if the hypothesis holds:**
1. Demand-side pooling of strangers, with a visible "X of 10 joined" threshold.
2. Price-lock and inventory certainty for peak dates, rather than a promise of discounts.
3. Name-deadline and deposit workflows built around the airline group rules above.
4. Transparent refund rules on pool failure.

---

## 3. Regulation relevant to an aggregator that collects travellers and money

| Area | Rule (primary where possible) | Implication for FlyTogether |
|---|---|---|
| **Travel-agent status** | Ministry of Tourism approval for travel agents is described as "purely a voluntary scheme" [S] ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2083795&reg=48&lang=2), returned 403 on fetch). Voluntary MoT guidelines for approving **OTAs** list ₹1 crore paid-up capital and 3 years of operation [S] ([nidhi.tourism.gov.in PDF](https://nidhi.tourism.gov.in/uploads/gallery/1659457488.pdf)) | No licence found to be mandatory. That is an inference, so confirm with a lawyer. To issue tickets, you need an **airline agent account** or an **IATA/consolidator** route. |
| **IATA accreditation** | Types: GoLite (EasyPay/card only), GoStandard (BSP cash and card), GoGlobal [S] ([iata.org](https://www.iata.org/en/services/travel-agency-program/accreditation-travel/)). GoLite financial security: marketing page says "no minimum". BSP Manual Ed. 8 says USD 5,000. **Conflict.** India-specific guarantee amounts: UNVERIFIED (blogs quote ₹8.4 lakh to ₹50 lakh) | For the MVP, partner with an existing IATA agent or consolidator instead of applying for accreditation. |
| **Air India "hidden groups"** | US$10 ADM per passenger segment for splitting 10+ passengers into individual PNRs (see §1.1) [S] | Do **not** buy 10+ individual tickets on one flight through one agent as a workaround. Use the group desk. |
| **Fare regulation, now** | Aircraft Rules 1937 Rule 135: airlines publish tariffs, and DGCA may act on excessive or predatory tariffs [S] ([Lexology summary](https://www.lexology.com/library/detail.aspx?g=4c8a345f-37a7-4e41-8482-63dae84b5820)). DGCA's Tariff Monitoring Unit tracks about 78 routes (about 27% of traffic) [S] ([IBTimes](https://www.ibtimes.co.in/dgcas-tariff-monitoring-unit-keeping-airfares-78-routes-check-minister-893787)). **Temporary caps** were imposed by MoCA on 6 Dec 2025 during the IndiGo disruption: ₹7,500 (≤500 km), ₹12,000 (500–1,000 km), ₹15,000 (1,000–1,500 km), ₹18,000 (>1,500 km) [F] ([Business Today](https://www.businesstoday.in/latest/corporate/story/indigo-chaos-govt-fixes-airfare-caps-rs-7500-rs-18000-limits-now-apply-across-all-domestic-routes-505425-2025-12-06)). Reported withdrawn with effect from 23 Mar 2026 [S] ([India TV](https://www.indiatvnews.com/news/india/air-travel-set-to-be-costly-as-civil-aviation-ministry-lifts-cap-on-domestic-airfare-from-march-23-2026-03-21-1034631)) | Fare caps can appear suddenly. The fare cap logic must be data, not code. |
| **Fare regulation, from 1 Jan 2027** | **Bharatiya Vayuyan Niyam, 2026**, notification dated 26 Oct 2026, Gazette 31 Oct 2026, in force 1 Jan 2027. Rule 192: airlines set tariffs considering costs, file them with DGCA and publish them. The Centre may issue time-bound directions in an "extraordinary situation". Booking pages and tickets must show the **total amount payable** plus base fare, taxes, fees, cancellation charges and refund conditions [F] ([Aviation Today](https://aviationtoday.in/india/india-notifies-new-aviation-rules-with-fare-transparency-and-safety-provisions/), [The Pamphlet](https://thepamphlet.in/union-govt-notifies-new-airfare-rules-under-bharatiya-vayuyan-niyam-2026/)). Gazette text not read: **verify G.S.R. number** | Quote screens should show the same itemised breakdown. |
| **Supreme Court PIL** | *S. Laxminarayanan v. Union of India* challenges dynamic pricing and festival surges. On 16 Oct 2026 the Centre said fare rules were finalised. Listed for 16 Nov 2026 [F] ([LiveLaw](https://www.livelaw.in/top-stories/rules-on-airfare-pricing-finalised-to-be-published-within-two-weeks-centre-tells-supreme-court-555047)). Outcome UNVERIFIED | Regulation of surge pricing is a live issue. If caps arrive, the "beat the surge" value shrinks. |
| **Payments (RBI)** | *RBI (Regulation of Payment Aggregators) Directions, 2025*, 15 Sep 2025, updated 11 Nov 2026 [F] ([Master Direction](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896), [press release](https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=61218)). "A non-bank entity shall seek authorisation for operating as a PA". Merchant funds are held in a separate escrow account at a scheduled commercial bank. Annex 1: "customer card credentials shall not be stored within the database or the server accessed by the merchant" | Be a **merchant** of a licensed PA (Razorpay or Cashfree type). Never hold other merchants' money and never store card data. Collecting money *for* airlines or other sellers could resemble payment aggregation, so get legal review. |
| **Hold-not-charge option** | RBI announced UPI **single-block-and-multiple-debits** on 7 Dec 2022 for e-commerce and hotel-booking use cases: funds are blocked in the customer's account and debited later [S] ([RBI press release](https://rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=54819)). NPCI implementation circular OC 200 not read: **UNVERIFIED** | Possible way to collect commitment **without** holding customer money. Check whether PAs support it. |
| **Unregulated deposits** | BUDS Act 2019 excludes business advances for goods or services, with provisos [S] ([Act PDF](https://lddashboard.legislative.gov.in/sites/default/files/A2019-21.pdf), timed out). **UNVERIFIED** | Deposits held for a pool that may never form need a lawyer's opinion. |
| **Data protection** | **DPDP Act 2023 and DPDP Rules 2025**, notified 14 Nov 2025 with an 18-month phased compliance period [F] ([PIB backgrounder](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf)). Requirements: a separate, clear consent notice stating the specific purpose; consent can be withdrawn at any time; rights to access, correct, update, erase and nominate; requests answered within **90 days**; affected individuals told of breaches without delay; a contact point displayed. Penalties: up to ₹250 cr (security safeguards), ₹200 cr (breach notification or children's data), ₹50 cr (other). The exact date for notice and consent rules is about 13 May 2027 per secondary sources: **UNVERIFIED** | Build notice, consent logs, erasure and breach runbooks now. Passenger ID details are personal data. |
| **E-commerce** | *Consumer Protection (E-Commerce) Rules, 2020*, G.S.R. 462(E), 23 Jul 2020 [S] ([rule text via LegitQuest](https://www.legitquest.com/act/consumer-protection-e-commerce-rules-2020/91C8)). 4(4)–(5): grievance officer named on the platform, acknowledgement within **48 h**, resolution within **one month**. 4(8): no cancellation charge on consumers unless the entity bears similar charges when it cancels unilaterally. 4(9): no pre-ticked consent. 4(10): refunds within a reasonable time. **Amendment Rules 2026**, in force **1 Jan 2027** [F] ([PIB, 10 Sep 2026](https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2308759&reg=48&lang=1)): partner with the National Consumer Helpline, give the complainant a copy of the recorded complaint, comply with the Dark Patterns Guidelines 2023 with a yearly self-audit and a displayed certificate, express consent for use of consumer information, and show "prior price" as the lowest price in the previous 30 days for any price reduction | Countdown timers ("only 2 seats left") and "save X%" claims are regulated. |

---

## 4. Demand evidence (numbers only, with sources)

| Metric | Value | Source |
|---|---|---|
| Domestic passengers, CY2025 | **166.946 million**, +3.48% over 161.331 million | [S] [Business Standard](https://www.business-standard.com/india-news/domestic-air-traffic-hits-166-9-million-in-2025-indigo-share-dips-in-dec-126020400030_1.html) (403 on fetch) |
| Nov 2025 | First month above 15 million | [S] [UNI](http://www.uniindia.com/domestic-air-passenger-traffic-crosses-15-million-mark-for-first-time-in-nov-dgca/india/news/3687434.html) |
| Oct 2026 | **132.96 lakh**, −5.22% YoY. Jan–Oct 2026: 1,356.48 lakh vs 1,373.97 lakh (−1.27%) | [F] [PTI via Udayavani, 30 Nov 2026](https://udayavani.com/business/dgca-domestic-air-passenger-traffic-data-indigo-market-share-rises-to-66-2-per-cent-in-october-857385?lang=en) |
| Market share, Oct 2026 | IndiGo 66.2%, Air India Group 24.5%, Akasa 6.7%, SpiceJet 1% | same [F] |
| Festive capacity, Oct 2025 | IndiGo 730 extra flights across 42 sectors; AI and AIX 486 across 20; SpiceJet 546 across 38. DGCA "rigorous oversight" of fares | [F] [News on AIR, 5 Oct 2025](https://www.newsonair.gov.in/indigo-air-india-spicejet-to-operate-additional-flights-as-dgca-monitors-fares) |
| Diwali 2025 (ixigo, booked 50–60 days ahead) | Mumbai–Patna ₹14,540 vs ₹9,584 (+52%). Bengaluru–Lucknow ₹9,899 vs ₹6,720 (+47%) | [S] [Business Standard](https://www.business-standard.com/amp/industry/news/airfares-surge-up-to-52-percent-this-diwali-as-rupee-weakens-125090301382_1.html) |
| Diwali/Chhath 2025 | Delhi–Patna minimum above ₹9,100 on 17–18 Oct vs ₹4,000–6,000 off-peak. Mumbai–Ranchi about ₹19,000 and ₹22,000 (17 and 18 Oct) | [F] [Upstox, 15 Oct 2025](https://upstox.com/news/trending/latest-updates/diwali-chhath-travel-turns-pricey-mumbai-ranchi-fares-hit-22-000-delhi-patna-tickets-cross-9-000/article-183101/) |
| Navratri / Durga Puja 2025 | Bengaluru–Kolkata above ₹14,000 vs about ₹7,000 a year earlier (Mint, 10 Oct 2025) | [S] search excerpt only: **UNVERIFIED** |
| Holi 2026 | Delhi–Patna ₹8,707–10,679 vs "normal" ₹4,000–5,000 (about 110%). The article names **no data source** | [F] [News24, 24 Feb 2026](https://news24online.com/business/flying-home-for-holi-air-tickets-on-delhi-patna-delhi-varanasi-routes-see-massive-150-rise-know-reason-why/756892/) |
| Counter-evidence | Diwali 2024: average fares reportedly **fell 20–25%** on many routes | [S] [Business Standard](https://www.business-standard.com/amp/industry/news/average-airfares-around-diwali-drop-20-25-on-many-domestic-routes-124101300164_1.html), headline only |

**Reading:** surges are real but **route- and year-specific**, concentrated on metro → Bihar/Jharkhand/UP/East sectors. They also vary by year: 2024 fares fell while 2025 fares rose. Total traffic **declined** year on year for most of 2026. "Festival demand" does not automatically mean a growing market.

---

## 5. Critical questions the panel will ask, with honest mitigations

| Risk / question | Why it is serious | Mitigation (honest) |
|---|---|---|
| **Will airlines quote at all, and cheaper?** | No published discount (§1.2). On peak flights displacement cost is high. IndiGo carries about two-thirds of the market, so one desk's "no" can block most routes | **Before building more:** send 10–20 real group-quote requests (off-peak and Diwali, 3 routes) and record each quote against the best individual fare on the same day. Success metric: share of requests where the quote is cheaper or the price lock beats the fare path 30 days later. |
| **Coordination failure** (pool never reaches 10) | Group fares need 10 passengers on the **same flight**, not just the same date. Vote-then-charter models cite "critical mass" as the core problem (Flugy) | Fallback plan: if the pool misses its deadline, offer a refund or an individual booking. Narrow the launch to 2–3 high-surge corridors and seed through student/hostel/company communities. |
| **Name lock and dropouts** | Names cannot change once submitted (IndiGo [S]). A member who drops out after names are submitted leaves an unsellable seat | Collect verified ID-exact names *before* submission. Make the forfeiture and name-change rules explicit at join time. Keep a waitlist to fill gaps before the name deadline only. |
| **Who carries the deposit risk?** | Airlines want a deposit or full payment. If members default, FlyTogether or a partner agent loses money | Collect each member's share ≥ X days before the airline deadline. Explore UPI block (SBMD). Never advance company money in the MVP. |
| **Unit economics** | Revenue per seat is a service fee or markup. Agent commission levels in India are not documented here (**UNVERIFIED**). Ops are manual (emails, quotes, names) | Model the fee per pool against the hours spent per pool. If ops time per pool × cost > fee, the model fails. Measure this in the pilot. |
| **Trust and fraud** | Strangers paying an unknown startup for tickets that don't exist yet. JetSmarter-style term changes caused lawsuits | Issue the PNR or e-ticket from the airline/agent channel. Publish refund rules in plain language. Never change terms after joining. |
| **Chargebacks and disputes** | A failed pool or a missed name deadline invites card disputes | Clear written consent and timeline acknowledgement, logged. Refunds via the original method within the published SLA. Grievance officer under the E-commerce Rules. |
| **Regulatory change** | Fare caps (Dec 2025), BVN 2026 (Jan 2027), SC PIL, E-commerce amendments (Jan 2027), DPDP (≈May 2027) | Store fare caps and disclosure text as configurable data. Assign a quarterly regulation review. |
| **"Why not just book early?"** | Early individual booking already avoids most of the surge | The value must be shown with data (pilot quotes vs fare-path logs). Otherwise pivot, for example to tools for group *organisers* (Adani One/agent-like), where a known group already exists. |

---

## 6. What we should build differently because of this

| # | Product requirement | Rule / evidence it comes from |
|---|---|---|
| R1 | **Default minimum pool = 10 passengers on one flight number + date** (not just route + date). Per-airline override (Air India PE 6 and Business 4; IndiGo/SpiceJet 7 where confirmed) | IndiGo T&C, Air India group page, AIX T&C (§1.1) |
| R2 | **Pool state machine**: `open → threshold_met → quote_requested → quote_received → deposit_collected → names_locked → ticketed`, plus `failed/refunded`. Every pool has a hard **expiry date** | Coordination risk (§5) |
| R3 | **Per-quote, admin-entered deposit %, balance date and name deadline.** No hard-coded 25%/21 days. Internal deadlines = airline deadline − buffer (default 3 days) | Conflicting and unpublished terms (§1.1). Adani One shows 25% / 21 d / 7 d only as one example |
| R4 | **Name capture exactly as on government ID** with a confirmation checkbox (not pre-ticked). Once names are locked: "Names cannot be changed after submission to the airline" | IndiGo "name changes are not permitted after names have been advised" [S]. E-commerce Rule 4(9) |
| R5 | **Refund-policy text per pool, shown before payment:** (a) pool fails → full refund to source within N days; (b) member cancels after names locked → airline group rule applies plus our fee, itemised; (c) airline cancels → full refund per DGCA CAR | CAR M-II 3(c), (d), (g), (h), (i). E-commerce Rule 4(8), 4(10) |
| R6 | **Itemised price display:** base fare, taxes, airline fees, cancellation charges, FlyTogether fee, total | BVN 2026 Rule 192 disclosures (from 1 Jan 2027). CAR 3(i) "fully disclosed" agent charges |
| R7 | **No dark patterns:** no fake "X joined" counts or fake timers. Any "save X%" claim needs a logged comparison basis (lowest individual fare in the prior 30 days) | E-commerce Amendment 2026 (dark patterns, prior price). Dark Patterns Guidelines 2023 |
| R8 | **Group PNR only, through an airline group desk or an accredited partner.** No splitting into individual PNRs | Air India hidden-group ADM (§1.1/§3) |
| R9 | **Payments through a licensed PA only.** No card data stored (tokens or PA-hosted checkout). Evaluate the UPI block (SBMD) for commitments | RBI PA Directions 2025, Annex 1. RBI 7 Dec 2022 statement |
| R10 | **DPDP pack:** standalone consent notice (purpose: group booking + airline submission), consent log, withdraw/erase flow, 90-day request SLA, breach runbook, data retention limit after travel | DPDP Act/Rules (PIB backgrounder) |
| R11 | **Grievance module:** named grievance officer, ticket ID, 48 h acknowledgement, 1-month resolution, copy of the recorded complaint to the user | E-commerce Rules 4(4)–(5) and 2026 amendment |
| R12 | **Configurable fare-cap table** (distance slabs) that can be switched on when MoCA imposes caps | MoCA caps, Dec 2025–Mar 2026 |
| R13 | **Experiment logging:** for every pool, log the group quote alongside the best individual fare at request time and at T-30/T-7 | Needed to test the core hypothesis (§1.2, §5) |

---

## 7. Could not verify (to-do before the pitch)
1. IndiGo's current group T&C: deposit vs 100% upfront, name deadline (21 or 30 days), minimum size (7 or 10), request email. Pages unreachable from this network.
2. Air India deposit %, name deadline and cancellation terms. Not published on the group page.
3. Akasa Air group (10+) process. No official page found.
4. SpiceJet current group threshold (6 or 10) and deposit terms.
5. Whether any Indian airline actually gives **lower** group fares on festival dates.
6. India-specific IATA financial security amounts. Agent commission and markup norms.
7. Any 2025–26 revision of DGCA CAR M-II (14-working-day claim).
8. BVN 2026 G.S.R. number and gazette text. Outcome of the SC PIL hearing on 16 Nov 2026.
9. Exact DPDP commencement dates per rule. BUDS Act treatment of pool deposits. NPCI SBMD merchant availability.
10. Mint Durga Puja 2025 figures. Business Standard CY2025 and Diwali figures (read only as excerpts).
