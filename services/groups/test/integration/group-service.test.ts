import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { createInput, setupServices, user } from '../helpers';

type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices();
});
afterEach(async () => t.close());

const errorOf = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  if (!(e instanceof AppError)) throw new Error(`expected AppError, got ${String(e)}`);
  return e;
};

describe('createGroup', () => {
  it('creates a gathering group with the creator as first member', async () => {
    const asha = user('Asha Rawat');
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
    expect(g).toMatchObject({
      title: 'Bengaluru → Delhi',
      originCode: 'BLR',
      destinationCode: 'DEL',
      travelDate: '2027-03-10',
      returnDate: null,
      status: 'GATHERING',
      seatsTaken: 2,
      memberCount: 1,
      minGroupSize: 10,
      targetSize: 40,
      isDemo: false,
      bookingDeadline: '2027-02-17T18:29:00.000Z',
      targetGroupFare: null,
      myMembership: { seats: 2, status: 'ACTIVE', quoteDecision: null },
    });
    const members = await t.db.select().from(schema.groupMembers);
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({
      userId: asha.userId,
      displayName: 'Asha Rawat',
      contactPhone: '+919876543210',
      maxAcceptableFare: 500_000,
      shareNameWithGroup: false,
    });
  });

  it('records the creator-reported individual fare with an honest basis', async () => {
    const g = await t.services.groups.createGroup(
      createInput({ referenceIndividualFare: 620_000 }),
      user(),
    );
    expect(g).toMatchObject({
      estimatedIndividualFare: 620_000,
      individualFareBasis: 'Reported by the group creator when creating the group',
      individualFareObservedAt: '2027-01-01',
      fareEstimateHasBasis: true,
    });
    const without = await t.services.groups.createGroup(
      createInput({ destinationCode: 'BOM' }),
      user(),
    );
    expect(without).toMatchObject({ estimatedIndividualFare: null, fareEstimateHasBasis: false });
  });

  it('keeps a custom title', async () => {
    const g = await t.services.groups.createGroup(
      createInput({ title: 'Wedding in Delhi' }),
      user(),
    );
    expect(g.title).toBe('Wedding in Delhi');
  });

  it('writes creation history and both events in the same transaction', async () => {
    const asha = user();
    const g = await t.services.groups.createGroup(createInput(), asha);
    const history = await t.db
      .select()
      .from(schema.groupStatusHistory)
      .where(eq(schema.groupStatusHistory.groupId, g.id));
    expect(history).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: 'GATHERING', changedBy: asha.userId }),
    ]);
    const events = await t.db.select().from(schema.outboxEvents);
    expect(events.map((e) => e.type).sort()).toEqual(['group.created', 'group.member_joined']);
    const created = events.find((e) => e.type === 'group.created')!;
    expect(created.payload).toEqual({
      groupId: g.id,
      route: 'BLR → DEL',
      recipientUserIds: [asha.userId],
      createdBy: asha.userId,
      travelDate: '2027-03-10',
    });
  });

  it('refuses when an identical joinable group exists (MATCHING_GROUP_EXISTS)', async () => {
    const first = await t.services.groups.createGroup(createInput(), user());
    const e = await errorOf(t.services.groups.createGroup(createInput(), user('Ravi Kumar')));
    expect(e).toMatchObject({ statusCode: 409, code: 'CONFLICT', reason: 'MATCHING_GROUP_EXISTS' });
    expect(e.details).toEqual({ groupIds: [first.id] });
  });

  it('matches on route + travel date + return date exactly', async () => {
    await t.services.groups.createGroup(createInput({ returnDate: '2027-03-15' }), user());
    // Different return date, one-way, other day, reverse route: all separate groups.
    await t.services.groups.createGroup(createInput({ returnDate: '2027-03-16' }), user());
    await t.services.groups.createGroup(createInput(), user());
    await t.services.groups.createGroup(createInput({ travelDate: '2027-03-11' }), user());
    await t.services.groups.createGroup(
      createInput({ originCode: 'DEL', destinationCode: 'BLR' }),
      user(),
    );
    const e = await errorOf(
      t.services.groups.createGroup(createInput({ returnDate: '2027-03-15' }), user()),
    );
    expect(e.reason).toBe('MATCHING_GROUP_EXISTS');
  });

  it('does not count groups the creator could not join anyway', async () => {
    const g = await t.services.groups.createGroup(createInput(), user());
    // Full for 6 seats (the per-member maximum), closed or past deadline: a new group may be formed.
    await t.db
      .update(schema.travelGroups)
      .set({ seatsTaken: 35 })
      .where(eq(schema.travelGroups.id, g.id));
    await expect(
      t.services.groups.createGroup(createInput({ seats: 6 }), user()),
    ).resolves.toBeDefined();
  });

  it('does not steer real travellers into demo groups', async () => {
    const g = await t.services.groups.createGroup(createInput(), user());
    await t.db
      .update(schema.travelGroups)
      .set({ isDemo: true })
      .where(eq(schema.travelGroups.id, g.id));
    await expect(t.services.groups.createGroup(createInput(), user())).resolves.toBeDefined();
  });

  it('rejects past dates, dates beyond the horizon and travel too soon', async () => {
    expect(
      (
        await errorOf(
          t.services.groups.createGroup(createInput({ travelDate: '2026-12-31' }), user()),
        )
      ).reason,
    ).toBe('TRAVEL_DATE_IN_PAST');
    expect(
      (
        await errorOf(
          t.services.groups.createGroup(createInput({ travelDate: '2027-12-31' }), user()),
        )
      ).reason,
    ).toBe('TRAVEL_DATE_BEYOND_HORIZON');
    expect(
      (
        await errorOf(
          t.services.groups.createGroup(createInput({ travelDate: '2027-01-02' }), user()),
        )
      ).reason,
    ).toBe('TRAVEL_TOO_SOON');
  });

  it('refuses more seats than the group size allows (422, not a database error)', async () => {
    const tiny = await setupServices({ rules: { defaultMinGroupSize: 2, defaultTargetSize: 4 } });
    try {
      const e = await errorOf(tiny.services.groups.createGroup(createInput({ seats: 5 }), user()));
      expect(e).toMatchObject({ statusCode: 422, reason: 'GROUP_FULL' });
    } finally {
      await tiny.close();
    }
  });

  it('applies the automatic status when the creator alone meets a small minimum', async () => {
    const small = await setupServices({ rules: { defaultMinGroupSize: 2, defaultTargetSize: 4 } });
    try {
      const g = await small.services.groups.createGroup(createInput({ seats: 2 }), user());
      expect(g.status).toBe('MIN_REACHED');
    } finally {
      await small.close();
    }
  });
});

describe('search and featured', () => {
  it("lets a second traveller find the creator's group", async () => {
    const g = await t.services.groups.createGroup(createInput(), user());
    const found = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10', toleranceDays: 0 },
      user('Ravi Kumar'),
    );
    expect(found.map((x) => x.id)).toEqual([g.id]);
    expect(found[0]!.myMembership).toBeNull();
  });

  it('ranks closest date first then fullest, within the tolerance', async () => {
    const exact = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const nextDay = await t.services.groups.createGroup(
      createInput({ travelDate: '2027-03-11', seats: 1 }),
      user(),
    );
    const prevDayFuller = await t.services.groups.createGroup(
      createInput({ travelDate: '2027-03-09', seats: 5 }),
      user(),
    );
    await t.services.groups.createGroup(createInput({ travelDate: '2027-03-13' }), user());
    const found = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10', toleranceDays: 1 },
      undefined,
    );
    expect(found.map((x) => x.id)).toEqual([exact.id, prevDayFuller.id, nextDay.id]);
  });

  it('uses the configured tolerance when the query does not give one', async () => {
    const wide = await setupServices({ rules: { matchToleranceDays: 2 } });
    try {
      const g = await wide.services.groups.createGroup(
        createInput({ travelDate: '2027-03-12' }),
        user(),
      );
      const found = await wide.services.groups.search(
        { from: 'BLR', to: 'DEL', date: '2027-03-10' },
        undefined,
      );
      expect(found.map((x) => x.id)).toEqual([g.id]);
    } finally {
      await wide.close();
    }
  });

  it('shows return-trip groups to a one-way search after one-way groups, and the reverse', async () => {
    const roundTrip = await t.services.groups.createGroup(
      createInput({ returnDate: '2027-03-15', seats: 5 }),
      user(),
    );
    // Creating stays strict: a one-way trip on the same date is a different group.
    const oneWay = await t.services.groups.createGroup(createInput(), user());
    const oneWaySearch = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10', toleranceDays: 0 },
      undefined,
    );
    expect(oneWaySearch.map((x) => x.id)).toEqual([oneWay.id, roundTrip.id]);
    const returnSearch = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10', returnDate: '2027-03-15', toleranceDays: 0 },
      undefined,
    );
    expect(returnSearch.map((x) => x.id)).toEqual([roundTrip.id, oneWay.id]);
    const otherReturn = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10', returnDate: '2027-03-20', toleranceDays: 0 },
      undefined,
    );
    expect(otherReturn.map((x) => x.id)).toEqual([oneWay.id]);
  });

  it('hides closed, past-deadline and too-full groups', async () => {
    const closed = await t.services.groups.createGroup(createInput(), user());
    await t.db
      .update(schema.travelGroups)
      .set({ status: 'QUOTE_RECEIVED' })
      .where(eq(schema.travelGroups.id, closed.id));
    const late = await t.services.groups.createGroup(
      createInput({ returnDate: '2027-03-12' }),
      user(),
    );
    await t.db
      .update(schema.travelGroups)
      .set({ bookingDeadline: new Date('2026-12-31T00:00:00Z') })
      .where(eq(schema.travelGroups.id, late.id));
    const full = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    await t.db
      .update(schema.travelGroups)
      .set({ seatsTaken: 38 })
      .where(eq(schema.travelGroups.id, full.id));
    expect(
      await t.services.groups.search(
        { from: 'BLR', to: 'DEL', date: '2027-03-10', seats: 3 },
        undefined,
      ),
    ).toEqual([]);
    const two = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10', seats: 2 },
      undefined,
    );
    expect(two.map((x) => x.id)).toEqual([full.id]);
  });

  it('features open groups with the most seats, soonest first', async () => {
    const a = await t.services.groups.createGroup(createInput({ seats: 3 }), user());
    const b = await t.services.groups.createGroup(
      createInput({ destinationCode: 'BOM', seats: 3, travelDate: '2027-02-20' }),
      user(),
    );
    const c = await t.services.groups.createGroup(
      createInput({ destinationCode: 'MAA', seats: 5 }),
      user(),
    );
    const featured = await t.services.groups.featured(2);
    expect(featured.map((x) => x.id)).toEqual([c.id, b.id]);
    expect((await t.services.groups.featured(6)).map((x) => x.id)).toEqual([c.id, b.id, a.id]);
  });
});

describe('getGroup and members', () => {
  it('returns 404 for unknown groups', async () => {
    const e = await errorOf(
      t.services.groups.getGroup('00000000-0000-4000-8000-000000000000', undefined),
    );
    expect(e.statusCode).toBe(404);
  });

  it('includes a fare estimate only when both fares are known', async () => {
    const g = await t.services.groups.createGroup(
      createInput({ referenceIndividualFare: 600_000 }),
      user(),
    );
    expect((await t.services.groups.getGroup(g.id, undefined)).fareEstimate).toBeNull();
    await t.db
      .update(schema.travelGroups)
      .set({ targetGroupFare: 450_000 })
      .where(eq(schema.travelGroups.id, g.id));
    const withFares = await t.services.groups.getGroup(g.id, undefined);
    expect(withFares.fareBasis).toBe('ESTIMATE');
    expect(withFares.fareEstimate).toEqual({
      seats: 1,
      individualFareTotal: 600_000,
      groupFareTotal: 450_000,
      platformFeeTotal: 19_900,
      feeTax: 0,
      totalPayable: 469_900,
      estimatedSaving: 130_100,
      isSaving: true,
    });
    expect(withFares).not.toHaveProperty('myMembership');
    expect(withFares.activeQuote).toBeNull();
  });

  it('shows co-travellers only names that were opted in, and only to members', async () => {
    const asha = user('Asha Rawat');
    const g = await t.services.groups.createGroup(
      createInput({ shareNameWithGroup: true, seats: 2 }),
      asha,
    );
    const ravi = user('Ravi Kumar Sharma');
    t.clock.advance(60_000);
    await t.services.membership.join(g.id, { seats: 1, shareNameWithGroup: false }, ravi);

    expect(await t.services.groups.members(g.id, user('Stranger'))).toEqual({ count: 2 });
    expect(await t.services.groups.members(g.id, undefined)).toEqual({ count: 2 });
    const asMember = await t.services.groups.members(g.id, ravi);
    expect(asMember.count).toBe(2);
    expect(asMember.members!.map((m) => [m.displayName, m.seats])).toEqual([
      ['Asha R.', 2],
      ['Traveller', 1],
    ]);
    expect(JSON.stringify(asMember)).not.toContain('+91');
    const asAdmin = await t.services.groups.members(g.id, {
      userId: 'a',
      name: 'Admin',
      role: 'ADMIN',
      phoneVerified: true,
    });
    expect(asAdmin.members).toHaveLength(2);
  });
});
