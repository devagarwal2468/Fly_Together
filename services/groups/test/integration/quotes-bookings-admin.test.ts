import { WITHOUT_SEAT_CAPS } from '../helpers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../../src/db/schema';
import {
  confirmBody,
  createBody,
  quoteBody,
  startHarness,
  type Harness,
  type TestUser,
} from './harness';

let h: Harness;
beforeEach(async () => {
  h = await startHarness({ defaultMinGroupSize: 3, defaultTargetSize: 8, ...WITHOUT_SEAT_CAPS });
});
afterEach(async () => h.close());

interface Scenario {
  groupId: string;
  asha: TestUser;
  ravi: TestUser;
  ops: TestUser;
}

/** Asha (2 seats, shares name) + Ravi (1 seat) → MIN_REACHED → REQUESTING_QUOTES → quote. */
async function quotedGroup(): Promise<Scenario & { quoteId: string }> {
  const asha = await h.user('Asha Rawat');
  const ravi = await h.user('Ravi Kumar');
  const ops = await h.admin();
  const g = (
    await h.call(
      asha,
      'POST',
      '/groups',
      createBody({ seats: 2, referenceIndividualFare: 600_000, shareNameWithGroup: true }),
    )
  ).json();
  h.clock.advance(1000);
  await h.call(ravi, 'POST', `/groups/${g.id}/join`, {
    seats: 1,
    contactPhone: '9876500000',
  });
  expect(
    (await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, { status: 'REQUESTING_QUOTES' }))
      .statusCode,
  ).toBe(200);
  const q = await h.call(
    ops,
    'POST',
    `/admin/groups/${g.id}/quotes`,
    quoteBody({
      baseFarePerSeat: 380_000,
      taxesAndFeesPerSeat: 70_000,
      depositPercentBps: 2_500,
      flightNumber: '6E 2134',
      nameSubmissionDeadline: '2027-02-20T23:59:00+05:30',
      cancellationTerms: 'Deposit non-refundable once names are submitted.',
    }),
  );
  expect(q.statusCode).toBe(201);
  return { groupId: g.id, asha, ravi, ops, quoteId: q.json().id };
}

describe('admin authorization', () => {
  it('USER gets 403 on every /admin route; anonymous gets 401', async () => {
    const asha = await h.user();
    const g = (await h.call(asha, 'POST', '/groups', createBody())).json();
    const routes: Array<[string, string, unknown?]> = [
      ['GET', '/admin/groups'],
      ['PATCH', `/admin/groups/${g.id}`, { title: 'Mine now' }],
      ['POST', `/admin/groups/${g.id}/status`, { status: 'CANCELLED' }],
      ['POST', `/admin/groups/${g.id}/quotes`, quoteBody()],
      ['GET', `/admin/groups/${g.id}/passengers`],
      ['GET', '/admin/bookings'],
      ['PATCH', `/admin/bookings/${g.id}`, { status: 'BOOKED' }],
      ['GET', '/admin/stats'],
    ];
    for (const [method, url, body] of routes) {
      const asUser = await h.call(asha, method as 'GET', url, body);
      expect(asUser.statusCode, `${method} ${url}`).toBe(403);
      expect(asUser.json().error.code).toBe('FORBIDDEN');
      expect((await h.call(undefined, method as 'GET', url, body)).statusCode).toBe(401);
    }
    const [row] = await h.db.select().from(schema.travelGroups);
    expect(row!.status).toBe('GATHERING');
  });
});

describe('quotes and responses', () => {
  it('exposes the itemised quote on the group and moves it to QUOTE_RECEIVED', async () => {
    const s = await quotedGroup();
    const g = (await h.call(s.asha, 'GET', `/groups/${s.groupId}`)).json();
    expect(g.status).toBe('QUOTE_RECEIVED');
    expect(g.activeQuote).toMatchObject({
      id: s.quoteId,
      airline: 'IndiGo',
      farePerSeat: 450_000,
      baseFarePerSeat: 380_000,
      taxesAndFeesPerSeat: 70_000,
      depositPercentBps: 2_500,
      flightNumber: '6E 2134',
      nameSubmissionDeadline: '2027-02-20T18:29:00.000Z',
      cancellationTerms: 'Deposit non-refundable once names are submitted.',
      balanceDueAt: null,
    });
    expect(g.fareBasis).toBe('QUOTE');
    expect(g.fareEstimate).toMatchObject({ seats: 2, totalPayable: 939_800 });
  });

  it('rejects an itemised quote whose parts do not add up (400)', async () => {
    const s = await quotedGroup();
    const res = await h.call(
      s.ops,
      'POST',
      `/admin/groups/${s.groupId}/quotes`,
      quoteBody({ baseFarePerSeat: 300_000, taxesAndFeesPerSeat: 1 }),
    );
    expect(res.statusCode).toBe(400);
  });

  it('CONFIRM needs ID names for every seat plus the attestation; REJECT needs nothing', async () => {
    const s = await quotedGroup();
    const url = `/groups/${s.groupId}/quote-response`;
    expect((await h.call(s.asha, 'POST', url, { decision: 'CONFIRM' })).statusCode).toBe(400);
    expect(
      (await h.call(s.asha, 'POST', url, { ...confirmBody(2), namesMatchGovernmentId: false }))
        .statusCode,
    ).toBe(400);
    expect((await h.call(s.asha, 'POST', url, confirmBody(1))).statusCode).toBe(400);
    const ok = await h.call(s.asha, 'POST', url, confirmBody(2));
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'SIMULATED',
      totalPayable: 939_800,
      estimatedSaving: 260_200,
    });
    expect(ok.body).not.toContain('Asha Rawat B');
    expect((await h.call(s.ravi, 'POST', url, { decision: 'REJECT' })).json().status).toBe(
      'DECLINED',
    );
  });

  it('quote-response supports Idempotency-Key replay', async () => {
    const s = await quotedGroup();
    const url = `/groups/${s.groupId}/quote-response`;
    const headers = { 'idempotency-key': 'respond-1' };
    const a = await h.call(s.asha, 'POST', url, confirmBody(2), headers);
    const b = await h.call(s.asha, 'POST', url, confirmBody(2), headers);
    expect(b.json()).toEqual(a.json());
    expect(b.headers['idempotent-replayed']).toBe('true');
    const c = await h.call(s.asha, 'POST', url, { decision: 'REJECT' }, headers);
    expect(c.json().error.reason).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('non-members cannot respond (403)', async () => {
    const s = await quotedGroup();
    const res = await h.call(await h.user(), 'POST', `/groups/${s.groupId}/quote-response`, {
      decision: 'REJECT',
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('bookings and BOLA', () => {
  it('user B cannot cancel user A’s booking (404), A can; after booking refunds are offline', async () => {
    const s = await quotedGroup();
    const booking = (
      await h.call(s.asha, 'POST', `/groups/${s.groupId}/quote-response`, confirmBody(2))
    ).json();
    const steal = await h.call(s.ravi, 'POST', `/bookings/${booking.id}/cancel`);
    expect(steal.statusCode).toBe(404);
    expect((await h.call(s.ravi, 'GET', '/me/bookings')).json().bookings).toEqual([]);
    expect((await h.call(s.asha, 'GET', '/me/bookings')).json().bookings).toHaveLength(1);

    const cancelled = await h.call(s.asha, 'POST', `/bookings/${booking.id}/cancel`);
    expect(cancelled.json().status).toBe('CANCELLED');

    const again = (
      await h.call(s.asha, 'POST', `/groups/${s.groupId}/quote-response`, confirmBody(2))
    ).json();
    expect(again.id).toBe(booking.id);
    await h.call(s.ops, 'POST', `/admin/groups/${s.groupId}/status`, {
      status: 'PASSENGER_CONFIRMATION',
    });
    const done = await h.call(s.ops, 'POST', `/admin/groups/${s.groupId}/status`, {
      status: 'BOOKING_CONFIRMED',
      note: 'Ticketed with IndiGo',
    });
    expect(done.json()).toMatchObject({ status: 'BOOKING_CONFIRMED', seatsTaken: 2 });
    const late = await h.call(s.asha, 'POST', `/bookings/${booking.id}/cancel`);
    expect(late.statusCode).toBe(422);
    expect(late.json().error).toMatchObject({
      reason: 'BOOKING_LOCKED',
      message: expect.stringMatching(/airline group-fare rules.*support/),
    });
    const names = await h.call(
      s.asha,
      'POST',
      `/groups/${s.groupId}/quote-response`,
      confirmBody(2),
    );
    expect(names.json().error.reason).toBe('BOOKING_LOCKED');
  });

  it('F5: after an admin marks a request BOOKED the member cannot REJECT, re-CONFIRM, leave or cancel it', async () => {
    const s = await quotedGroup();
    const booking = (
      await h.call(s.asha, 'POST', `/groups/${s.groupId}/quote-response`, confirmBody(2))
    ).json();
    const booked = await h.call(s.ops, 'PATCH', `/admin/bookings/${booking.id}`, {
      status: 'BOOKED',
    });
    expect(booked.json().status).toBe('BOOKED');
    const attempts: Array<[string, unknown?]> = [
      [`/groups/${s.groupId}/quote-response`, { decision: 'REJECT' }],
      [`/groups/${s.groupId}/quote-response`, confirmBody(2, 'Someone Else')],
      [`/groups/${s.groupId}/leave`],
      [`/bookings/${booking.id}/cancel`],
    ];
    for (const [url, body] of attempts) {
      const res = await h.call(s.asha, 'POST', url, body);
      expect(res.statusCode, url).toBe(422);
      expect(res.json().error.reason, url).toBe('BOOKING_LOCKED');
    }
    const after = (await h.call(s.ops, 'GET', `/admin/bookings?groupId=${s.groupId}`)).json();
    expect(after.bookings[0]).toMatchObject({
      id: booking.id,
      status: 'BOOKED',
      passengerNames: ['Asha Rawat', 'Asha Rawat B'],
    });
    expect((await h.call(s.asha, 'GET', `/groups/${s.groupId}`)).json().seatsTaken).toBe(3);
  });

  it('passenger contact data and ID names are admin-only', async () => {
    const s = await quotedGroup();
    await h.call(s.asha, 'POST', `/groups/${s.groupId}/quote-response`, confirmBody(2));
    const asMember = await h.call(s.ravi, 'GET', `/groups/${s.groupId}/members`);
    expect(asMember.body).not.toMatch(/\+91|Asha Rawat|Ravi Kumar/);
    expect(asMember.json().members.map((m: { displayName: string }) => m.displayName)).toEqual([
      'Asha R.',
      'Traveller',
    ]);
    expect((await h.call(s.ravi, 'GET', `/admin/groups/${s.groupId}/passengers`)).statusCode).toBe(
      403,
    );
    const asAdmin = await h.call(s.ops, 'GET', `/admin/groups/${s.groupId}/passengers`);
    expect(asAdmin.json().passengers).toEqual([
      expect.objectContaining({
        fullName: 'Asha Rawat',
        contactPhone: '+919876543210',
        seats: 2,
        quoteDecision: 'CONFIRM',
        passengerNames: ['Asha Rawat', 'Asha Rawat B'],
      }),
      expect.objectContaining({
        fullName: 'Ravi Kumar',
        contactPhone: '+919876500000',
        seats: 1,
        quoteDecision: null,
        passengerNames: null,
      }),
    ]);
  });

  it('admin lists and moves booking requests', async () => {
    const s = await quotedGroup();
    const b = (
      await h.call(s.asha, 'POST', `/groups/${s.groupId}/quote-response`, confirmBody(2))
    ).json();
    const list = await h.call(
      s.ops,
      'GET',
      `/admin/bookings?status=CONFIRMED&groupId=${s.groupId}`,
    );
    expect(list.json().bookings).toEqual([
      expect.objectContaining({ id: b.id, passengerNames: ['Asha Rawat', 'Asha Rawat B'] }),
    ]);
    expect((await h.call(s.ops, 'GET', '/admin/bookings?status=PAID')).statusCode).toBe(400);
    const moved = await h.call(s.ops, 'PATCH', `/admin/bookings/${b.id}`, { status: 'BOOKED' });
    expect(moved.json().status).toBe('BOOKED');
    const back = await h.call(s.ops, 'PATCH', `/admin/bookings/${b.id}`, { status: 'CONFIRMED' });
    expect(back.statusCode).toBe(422);
    expect(back.json().error.reason).toBe('INVALID_TRANSITION');
  });
});

describe('admin group management', () => {
  it('lists groups with keyset pagination and a status filter', async () => {
    const ops = await h.admin();
    for (const dest of ['BOM', 'MAA', 'HYD']) {
      h.clock.advance(1000);
      await h.call(await h.user(), 'POST', '/groups', createBody({ destinationCode: dest }));
    }
    const p1 = (await h.call(ops, 'GET', '/admin/groups?limit=2')).json();
    expect(p1.groups).toHaveLength(2);
    const p2 = (
      await h.call(ops, 'GET', `/admin/groups?limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`)
    ).json();
    expect(p2.groups).toHaveLength(1);
    expect(p2.nextCursor).toBeNull();
    expect((await h.call(ops, 'GET', '/admin/groups?status=GATHERING')).json().groups).toHaveLength(
      3,
    );
    expect((await h.call(ops, 'GET', '/admin/groups?status=NOPE')).statusCode).toBe(400);
  });

  it('PATCH validates size rules and records the fare basis', async () => {
    const ops = await h.admin();
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody({ seats: 5 }))).json();
    const low = await h.call(ops, 'PATCH', `/admin/groups/${g.id}`, { targetSize: 4 });
    expect(low.json().error.reason).toBe('TARGET_BELOW_SEATS_TAKEN');
    expect((await h.call(ops, 'PATCH', `/admin/groups/${g.id}`, {})).statusCode).toBe(400);
    const ok = await h.call(ops, 'PATCH', `/admin/groups/${g.id}`, {
      estimatedIndividualFare: 610_000,
      individualFareBasis: 'Lowest fare seen on airline site, 2026-12-10',
      individualFareObservedAt: '2026-12-10',
      targetGroupFare: 480_000,
      isDemo: true,
    });
    expect(ok.json()).toMatchObject({
      isDemo: true,
      fareEstimateHasBasis: true,
      fareBasis: 'ESTIMATE',
      fareEstimate: { seats: 1, totalPayable: 499_900 },
    });
  });

  it('status changes follow the domain workflow', async () => {
    const ops = await h.admin();
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody({ seats: 1 }))).json();
    const bad = await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, {
      status: 'QUOTE_RECEIVED',
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.reason).toBe('INVALID_TRANSITION');
    const min = await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, {
      status: 'MIN_REACHED',
    });
    expect(min.json().error.reason).toBe('MIN_NOT_REACHED');
  });

  it('stats reflect the data and exclude demo groups by default', async () => {
    const s = await quotedGroup();
    const ops = s.ops;
    const res = await h.call(ops, 'GET', '/admin/stats');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      activeGroups: 1,
      totalGroups: 1,
      passengersGrouped: 3,
      conversion: { created: 1, reachedMinimum: 1, quoted: 1, booked: 0 },
      popularRoutes: [{ originCode: 'BLR', destinationCode: 'DEL', groups: 1, seats: 3 }],
    });
    await h.call(ops, 'PATCH', `/admin/groups/${s.groupId}`, { isDemo: true });
    expect((await h.call(ops, 'GET', '/admin/stats')).json().totalGroups).toBe(0);
    expect((await h.call(ops, 'GET', '/admin/stats?includeDemo=true')).json().totalGroups).toBe(1);
  });
});

describe('transactional outbox', () => {
  it('writes a row for every event type the service produces, with valid payloads', async () => {
    const s = await quotedGroup();
    await h.call(s.asha, 'POST', `/groups/${s.groupId}/quote-response`, confirmBody(2));
    await h.call(s.ravi, 'POST', `/groups/${s.groupId}/leave`);
    const rows = await h.db.select().from(schema.outboxEvents);
    expect(new Set(rows.map((r) => r.type))).toEqual(
      new Set([
        'group.created',
        'group.member_joined',
        'group.member_left',
        'group.status_changed',
        'group.quote_added',
        'group.quote_responded',
      ]),
    );
    expect(rows.every((r) => r.source === 'groups' && r.publishedAt === null)).toBe(true);
    const left = rows.find((r) => r.type === 'group.member_left')!;
    expect(left.payload).toMatchObject({
      route: 'BLR → DEL',
      userId: s.ravi.id,
      recipientUserIds: [s.asha.id, s.ravi.id],
    });
  });
});
