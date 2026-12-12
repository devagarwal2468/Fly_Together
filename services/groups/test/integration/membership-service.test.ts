import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { createInput, joinInput, setupServices, user, WITHOUT_SEAT_CAPS } from '../helpers';

type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({
    rules: { defaultMinGroupSize: 4, defaultTargetSize: 6, ...WITHOUT_SEAT_CAPS },
  });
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

const eventsOf = async (type: string) =>
  (await t.db.select().from(schema.outboxEvents)).filter((e) => e.type === type);

describe('join', () => {
  it('adds seats, the member and a member_joined event for all active members', async () => {
    const asha = user('Asha Rawat');
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), asha);
    const ravi = user('Ravi Kumar');
    t.clock.advance(1000);
    const after = await t.services.membership.join(
      g.id,
      joinInput({ seats: 2, contactPhone: '+91 98765 43211' }),
      ravi,
    );
    expect(after).toMatchObject({
      seatsTaken: 3,
      memberCount: 2,
      status: 'GATHERING',
      myMembership: { seats: 2, status: 'ACTIVE', quoteDecision: null },
    });
    const joined = await eventsOf('group.member_joined');
    expect(joined.at(-1)!.payload).toMatchObject({
      userId: ravi.userId,
      seats: 2,
      seatsTaken: 3,
      targetSize: 6,
      route: 'BLR → DEL',
      recipientUserIds: [asha.userId, ravi.userId],
    });
  });

  it('refuses a duplicate membership with 409 ALREADY_MEMBER', async () => {
    const asha = user();
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), asha);
    const e = await errorOf(t.services.membership.join(g.id, joinInput(), asha));
    expect(e).toMatchObject({ statusCode: 409, reason: 'ALREADY_MEMBER' });
  });

  it('refuses after the booking deadline (422 DEADLINE_PASSED)', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    t.clock.now = new Date(new Date(g.bookingDeadline).getTime() + 1000);
    const e = await errorOf(t.services.membership.join(g.id, joinInput(), user()));
    expect(e).toMatchObject({ statusCode: 422, reason: 'DEADLINE_PASSED' });
  });

  it('refuses when the seats do not fit (422 GROUP_FULL)', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 5 }), user());
    const e = await errorOf(t.services.membership.join(g.id, joinInput({ seats: 2 }), user()));
    expect(e).toMatchObject({ statusCode: 422, reason: 'GROUP_FULL' });
    const [row] = await t.db.select().from(schema.travelGroups);
    expect(row!.seatsTaken).toBe(5);
  });

  it('refuses closed groups (422 GROUP_CLOSED) and unknown groups (404)', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    await t.db
      .update(schema.travelGroups)
      .set({ status: 'QUOTE_RECEIVED' })
      .where(eq(schema.travelGroups.id, g.id));
    expect(await errorOf(t.services.membership.join(g.id, joinInput(), user()))).toMatchObject({
      statusCode: 422,
      reason: 'GROUP_CLOSED',
    });
    expect(
      (
        await errorOf(
          t.services.membership.join('00000000-0000-4000-8000-000000000000', joinInput(), user()),
        )
      ).statusCode,
    ).toBe(404);
  });

  it('moves to MIN_REACHED automatically and records why', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), user());
    const after = await t.services.membership.join(g.id, joinInput({ seats: 2 }), user());
    expect(after.status).toBe('MIN_REACHED');
    const history = await t.db
      .select()
      .from(schema.groupStatusHistory)
      .where(eq(schema.groupStatusHistory.groupId, g.id));
    expect(history.map((h) => [h.fromStatus, h.toStatus])).toEqual([
      [null, 'GATHERING'],
      ['GATHERING', 'MIN_REACHED'],
    ]);
    const changed = await eventsOf('group.status_changed');
    expect(changed).toHaveLength(1);
    expect(changed[0]!.payload).toMatchObject({ from: 'GATHERING', to: 'MIN_REACHED' });
    expect((changed[0]!.payload as { recipientUserIds: string[] }).recipientUserIds).toHaveLength(
      2,
    );
  });

  it('never overbooks under parallel joins', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => t.services.membership.join(g.id, joinInput(), user())),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    const [row] = await t.db.select().from(schema.travelGroups);
    expect(row!.seatsTaken).toBe(6);
    expect(row!.memberCount).toBe(6);
  });
});

describe('leave', () => {
  it('releases seats, returns to GATHERING and tells the leaver too', async () => {
    const asha = user();
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
    const ravi = user('Ravi Kumar');
    await t.services.membership.join(g.id, joinInput({ seats: 2 }), ravi);
    const after = await t.services.membership.leave(g.id, ravi);
    expect(after).toMatchObject({
      seatsTaken: 2,
      memberCount: 1,
      status: 'GATHERING',
      myMembership: null,
    });
    const left = await eventsOf('group.member_left');
    expect(left[0]!.payload).toMatchObject({
      userId: ravi.userId,
      seats: 2,
      seatsTaken: 2,
      recipientUserIds: [asha.userId, ravi.userId],
    });
    // Only the first arrival at MIN_REACHED is announced; the drop back is recorded silently (F7).
    const changed = await eventsOf('group.status_changed');
    expect(changed.map((e) => (e.payload as { to: string }).to)).toEqual(['MIN_REACHED']);
    const history = await t.db
      .select()
      .from(schema.groupStatusHistory)
      .where(eq(schema.groupStatusHistory.groupId, g.id));
    expect(history.map((h) => h.toStatus)).toContain('GATHERING');
    const [m] = await t.db
      .select()
      .from(schema.groupMembers)
      .where(eq(schema.groupMembers.userId, ravi.userId));
    expect(m).toMatchObject({ status: 'LEFT' });
    expect(m!.leftAt).toBeInstanceOf(Date);
  });

  it('lets a traveller re-join after leaving, once the cooldown is over', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const ravi = user();
    await t.services.membership.join(g.id, joinInput(), ravi);
    await t.services.membership.leave(g.id, ravi);
    t.clock.advance(t.rules.rejoinCooldownHours * 3_600_000);
    const again = await t.services.membership.join(g.id, joinInput({ seats: 3 }), ravi);
    expect(again.myMembership?.seats).toBe(3);
  });

  it('refuses non-members and locked bookings', async () => {
    const asha = user();
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), asha);
    expect(await errorOf(t.services.membership.leave(g.id, user()))).toMatchObject({
      statusCode: 422,
      reason: 'NOT_A_MEMBER',
    });
    await t.db
      .update(schema.travelGroups)
      .set({ status: 'BOOKING_CONFIRMED' })
      .where(eq(schema.travelGroups.id, g.id));
    expect(await errorOf(t.services.membership.leave(g.id, asha))).toMatchObject({
      statusCode: 422,
      reason: 'BOOKING_LOCKED',
    });
  });
});

describe('leave a cancelled group', () => {
  it('answers 422 GROUP_CLOSED with a message about the cancellation', async () => {
    const asha = user();
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), asha);
    await t.db
      .update(schema.travelGroups)
      .set({ status: 'CANCELLED' })
      .where(eq(schema.travelGroups.id, g.id));
    const e = await errorOf(t.services.membership.leave(g.id, asha));
    expect(e).toMatchObject({ statusCode: 422, reason: 'GROUP_CLOSED' });
    expect(e.message).toMatch(/cancelled/i);
    expect(e.message).not.toMatch(/booking is confirmed/i);
  });
});

describe('myGroups', () => {
  it('lists active memberships with the fare for my seats', async () => {
    const asha = user();
    const g = await t.services.groups.createGroup(
      createInput({ seats: 3, referenceIndividualFare: 600_000 }),
      asha,
    );
    await t.services.groups.createGroup(createInput({ destinationCode: 'BOM' }), user());
    await t.db
      .update(schema.travelGroups)
      .set({ targetGroupFare: 500_000 })
      .where(eq(schema.travelGroups.id, g.id));
    const mine = await t.services.groups.myGroups(asha);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      id: g.id,
      fareBasis: 'ESTIMATE',
      activeQuote: null,
      fareEstimate: { seats: 3, groupFareTotal: 1_500_000, totalPayable: 1_559_700 },
    });
  });
});
