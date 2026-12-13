#!/usr/bin/env node
/**
 * Seeds clearly labelled DEMO data through the public service APIs (same validation and rules as
 * real users). Talks to identity and groups directly because the gateway rate-limits sign-ups.
 *
 *   npm run seed                      (stack must be running: npm run dev -- --api)
 *
 * Honesty rules applied here:
 *  - every group is flagged isDemo and titled with "(demo)" in the UI via that flag;
 *  - fares are illustrative and their basis says so — they are not observed airline prices;
 *  - festival dates come from the Government of India holiday list for 2027 (DoPT O.M. dated
 *    16.07.2026, as reported by secondary sources); travel dates are a few days before;
 *  - the airline on the demo quote is fictional ("Sample Carrier (demo)").
 *
 * Phone verification (F6): creating or joining a group needs a verified mobile number, so every
 * demo traveller verifies a made-up number through the real flow. The code is read from
 * identity's development-only SMS outbox (GET /dev/sms-outbox/latest), which exists only when
 * NODE_ENV is not production and answers only this machine; no SMS is ever sent. On a public
 * demo deployment (identity PUBLIC_DEMO=true) the code comes back in the challenge instead.
 */
const IDENTITY = process.env.IDENTITY_URL ?? 'http://127.0.0.1:4001';
const GROUPS = process.env.GROUPS_URL ?? 'http://127.0.0.1:4002';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@flytogether.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'ops console dev only 2027';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo traveller password 2027';

const FIRST = [
  'Aarav',
  'Ananya',
  'Rohan',
  'Priya',
  'Vikram',
  'Sneha',
  'Arjun',
  'Kavya',
  'Rahul',
  'Ishita',
  'Siddharth',
  'Neha',
  'Aditya',
  'Pooja',
  'Karan',
  'Meera',
  'Nikhil',
  'Divya',
  'Manish',
  'Ritu',
  'Saurabh',
  'Anjali',
  'Varun',
  'Shreya',
  'Amit',
  'Tanvi',
  'Harsh',
  'Nisha',
  'Deepak',
  'Swati',
];
const LAST = [
  'Sharma',
  'Verma',
  'Iyer',
  'Reddy',
  'Nair',
  'Gupta',
  'Singh',
  'Das',
  'Joshi',
  'Kulkarni',
  'Mishra',
  'Rawat',
];

const rupees = (r) => Math.round(r * 100);
const BASIS = 'Illustrative demo figure — not an observed airline fare';

/** [title, from, to, travelDate, returnDate, target, seatsToFill, individual ₹, target group ₹] */
const GROUPS_PLAN = [
  ['Diwali 2027', 'BLR', 'DEL', '2027-10-26', null, 40, 28, 18000, 12000],
  ['Diwali 2027', 'BOM', 'PAT', '2027-10-26', null, 40, 17, 16500, 11500],
  ['Diwali 2027', 'HYD', 'LKO', '2027-10-25', '2027-11-01', 30, 9, 14500, 10500],
  ['Durga Puja 2027', 'DEL', 'CCU', '2027-10-04', null, 30, 21, 13000, 9500],
  ['Dussehra 2027', 'PNQ', 'VNS', '2027-10-06', null, 25, 12, 12500, 9000],
  ['Holi 2027', 'BLR', 'PAT', '2027-03-19', null, 30, 6, 11000, 8500],
  ['Summer holidays 2027', 'MAA', 'DED', '2027-05-28', '2027-06-08', 20, 4, 15500, 12000],
];

async function call(base, method, path, token, body, extraHeaders = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return { status: res.status, body: json };
}

/**
 * Verifies `phone` for the signed-in user through the dev outbox and returns a fresh access
 * token that carries pv: true.
 */
async function verifyPhone(session, phone) {
  const sent = await call(IDENTITY, 'POST', '/me/phone/verification', session.accessToken, {
    phone,
  });
  if (sent.status !== 202) throw new Error(`phone code for ${phone}: ${JSON.stringify(sent.body)}`);
  const ok = await call(IDENTITY, 'POST', '/me/phone/verification/confirm', session.accessToken, {
    code: sent.body.demoCode ?? (await devOutboxCode(phone)),
  });
  if (ok.status !== 200) throw new Error(`phone confirm for ${phone}: ${JSON.stringify(ok.body)}`);
  const refreshed = await call(IDENTITY, 'POST', '/auth/refresh', undefined, {
    refreshToken: session.refreshToken,
  });
  if (refreshed.status !== 200) throw new Error(`refresh: ${JSON.stringify(refreshed.body)}`);
  return refreshed.body.accessToken;
}

/** Development: identity's loopback-only outbox. A public demo returns the code as demoCode. */
async function devOutboxCode(phone) {
  const dev = await call(
    IDENTITY,
    'GET',
    `/dev/sms-outbox/latest?phone=${encodeURIComponent(phone)}`,
  );
  if (dev.status !== 200)
    throw new Error(
      `the development SMS outbox is unavailable (${dev.status}); run the stack with npm run dev`,
    );
  return dev.body.code;
}

async function signIn(email, password, name, phone) {
  let session;
  const login = await call(IDENTITY, 'POST', '/auth/login', undefined, { email, password });
  if (login.status === 200) session = login.body;
  else {
    if (!name) throw new Error(`login failed for ${email}: ${JSON.stringify(login.body)}`);
    const reg = await call(IDENTITY, 'POST', '/auth/register', undefined, {
      name,
      email,
      password: DEMO_PASSWORD,
      acceptTerms: true,
    });
    if (reg.status !== 201)
      throw new Error(`register failed for ${email}: ${JSON.stringify(reg.body)}`);
    session = reg.body;
  }
  if (!phone || session.user.phoneVerifiedAt) return session.accessToken;
  return verifyPhone(session, phone);
}

async function main() {
  const admin = await signIn(ADMIN_EMAIL, ADMIN_PASSWORD);
  const existing = await call(GROUPS, 'GET', '/admin/groups?limit=100', admin);
  if (
    existing.status === 200 &&
    (existing.body.items ?? existing.body.groups ?? []).some((g) => g.isDemo)
  ) {
    console.log('Demo data already present — nothing to do.');
    return;
  }

  let userNo = 0;
  const nextUser = async () => {
    const i = userNo++;
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
    const token = await signIn(
      `demo.traveller${i + 1}@demo.flytogether.local`,
      DEMO_PASSWORD,
      name,
      // Made-up demo numbers (+91 69990 0NNNN); only the dev outbox ever "receives" them.
      `+9169990${String(i + 1).padStart(5, '0')}`,
    );
    return token;
  };

  const summary = [];
  for (const [label, from, to, date, ret, target, fill, individual, groupFare] of GROUPS_PLAN) {
    const creator = await nextUser();
    const created = await call(GROUPS, 'POST', '/groups', creator, {
      title: `${label} · ${from} → ${to}`,
      originCode: from,
      destinationCode: to,
      travelDate: date,
      returnDate: ret,
      seats: 2,
      maxAcceptableFare: rupees(individual * 0.85),
      contactPhone: '9000000000',
      shareNameWithGroup: true,
    });
    if (created.status !== 201)
      throw new Error(`create ${from}-${to}: ${JSON.stringify(created.body)}`);
    const id = created.body.id;

    const patch = await call(GROUPS, 'PATCH', `/admin/groups/${id}`, admin, {
      isDemo: true,
      targetSize: target,
      estimatedIndividualFare: rupees(individual),
      targetGroupFare: rupees(groupFare),
      individualFareBasis: BASIS,
      individualFareObservedAt: new Date().toISOString().slice(0, 10),
    });
    if (patch.status !== 200) throw new Error(`patch ${id}: ${JSON.stringify(patch.body)}`);

    let seats = 2;
    while (seats < fill) {
      const want = Math.min(fill - seats, 1 + (userNo % 3));
      const token = await nextUser();
      const r = await call(GROUPS, 'POST', `/groups/${id}/join`, token, {
        seats: want,
        shareNameWithGroup: userNo % 2 === 0,
      });
      if (r.status !== 201 && r.status !== 200)
        throw new Error(`join ${id}: ${JSON.stringify(r.body)}`);
      seats += want;
    }
    summary.push({ id, route: `${from}→${to}`, date, seats: `${seats}/${target}` });
  }

  // Walk one group through the quote workflow so the demo shows every stage of the timeline.
  const showcase = summary[3];
  await call(GROUPS, 'POST', `/admin/groups/${showcase.id}/status`, admin, {
    status: 'REQUESTING_QUOTES',
    note: 'Demo: quote requested',
  });
  const quote = await call(GROUPS, 'POST', `/admin/groups/${showcase.id}/quotes`, admin, {
    airline: 'Sample Carrier (demo)',
    flightNumber: 'SC 101',
    flightDetails: 'Demo quote for illustration — not a real airline offer',
    farePerSeat: rupees(9800),
    baseFarePerSeat: rupees(8400),
    taxesAndFeesPerSeat: rupees(1400),
    depositPercentBps: 2500,
    validUntil: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    nameSubmissionDeadline: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    cancellationTerms:
      'Demo terms: deposit non-refundable after names are submitted; airline group-fare rules apply.',
    bestIndividualFareAtQuote: rupees(13000),
  });
  if (quote.status !== 201) throw new Error(`quote: ${JSON.stringify(quote.body)}`);

  console.table(summary);
  console.log(
    `Seeded ${summary.length} demo groups and ${userNo} demo travellers (password: "${DEMO_PASSWORD}").`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
