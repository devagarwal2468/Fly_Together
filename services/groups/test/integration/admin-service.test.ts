import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import { RespondToQuoteInput, UpdateGroupInput } from '@ft/contracts';
import * as schema from '../../src/db/schema';
import {
  admin,
  createInput,
  joinInput,
  names,
  quoteInput,
  setupServices,
  user,
  WITHOUT_SEAT_CAPS,
} from '../helpers';

type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({
    rules: { defaultMinGroupSize: 3, defaultTargetSize: 8, ...WITHOUT_SEAT_CAPS },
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
const confirm = (n: number) =>
  RespondToQuoteInput.parse({
    decision: 'CONFIRM',
    passengers: names(n),
    namesMatchGovernmentId: true,
  });

describe('changeStatus', () => {
  it('enforces the domain workflow (422 INVALID_TRANSITION)', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const e = await errorOf(
      t.services.admin.changeStatus(g.id, { status: 'BOOKING_CONFIRMED' }, admin()),
    );
    expect(e).toMatchObject({ statusCode: 422, reason: 'INVALID_TRANSITION' });
  });

  it('cannot set MIN_REACHED by hand below the minimum', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const e = await errorOf(
      t.services.admin.changeStatus(g.id, { status: 'MIN_REACHED' }, admin()),
    );
    expect(e).toMatchObject({ statusCode: 422, reason: 'MIN_NOT_REACHED' });
  });

  it('records history with the admin and note, and notifies active members', async () => {
    const asha = user();
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 3 }), asha);
    const after = await t.services.admin.changeStatus(
      g.id,
      { status: 'REQUESTING_QUOTES', note: 'Asked IndiGo and Air India' },
      ops,
    );
    expect(after.status).toBe('REQUESTING_QUOTES');
    const history = await t.db
      .select()
      .from(schema.groupStatusHistory)
      .where(eq(schema.groupStatusHistory.groupId, g.id));
    expect(history.at(-1)).toMatchObject({
      fromStatus: 'MIN_REACHED',
      toStatus: 'REQUESTING_QUOTES',
      note: 'Asked IndiGo and Air India',
      changedBy: ops.userId,
    });
    const events = (await t.db.select().from(schema.outboxEvents)).filter(
      (e) => e.type === 'group.status_changed',
    );
    expect(events.at(-1)!.payload).toMatchObject({
      from: 'MIN_REACHED',
      to: 'REQUESTING_QUOTES',
      note: 'Asked IndiGo and Air India',
      recipientUserIds: [asha.userId],
    });
  });

  it('BOOKING_CONFIRMED books confirmations and drops the undecided and rejecting', async () => {
    const asha = user('Asha Rawat');
    const ravi = user('Ravi Kumar');
    const neha = user('Neha Singh');
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
    t.clock.advance(1000);
    await t.services.membership.join(g.id, joinInput({ seats: 2 }), ravi);
    t.clock.advance(1000);
    await t.services.membership.join(g.id, joinInput({ seats: 1 }), neha);
    await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
    await t.services.quotes.addQuote(g.id, quoteInput(), ops);
    const booking = await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.quotes.respond(g.id, RespondToQuoteInput.parse({ decision: 'REJECT' }), ravi);
    await t.services.admin.changeStatus(g.id, { status: 'PASSENGER_CONFIRMATION' }, ops);
    const done = await t.services.admin.changeStatus(g.id, { status: 'BOOKING_CONFIRMED' }, ops);

    expect(done).toMatchObject({ status: 'BOOKING_CONFIRMED', seatsTaken: 2, memberCount: 1 });
    const [b] = await t.db
      .select()
      .from(schema.bookingRequests)
      .where(eq(schema.bookingRequests.id, booking.id));
    expect(b!.status).toBe('BOOKED');
    const members = await t.db.select().from(schema.groupMembers);
    expect(Object.fromEntries(members.map((m) => [m.userId, m.status]))).toEqual({
      [asha.userId]: 'ACTIVE',
      [ravi.userId]: 'DROPPED',
      [neha.userId]: 'DROPPED',
    });
    const last = (await t.db.select().from(schema.outboxEvents))
      .filter((e) => e.type === 'group.status_changed')
      .at(-1)!;
    // Dropped travellers are told too.
    expect((last.payload as { recipientUserIds: string[] }).recipientUserIds.sort()).toEqual(
      [asha.userId, ravi.userId, neha.userId].sort(),
    );
  });

  it('refuses BOOKING_CONFIRMED with nobody confirmed', async () => {
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 3 }), user());
    await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
    await t.services.quotes.addQuote(g.id, quoteInput(), ops);
    await t.services.admin.changeStatus(g.id, { status: 'PASSENGER_CONFIRMATION' }, ops);
    expect(
      await errorOf(t.services.admin.changeStatus(g.id, { status: 'BOOKING_CONFIRMED' }, ops)),
    ).toMatchObject({ statusCode: 422, reason: 'NO_CONFIRMED_PASSENGERS' });
  });

  it('QUOTE_RECEIVED needs an active quote; going back to REQUESTING_QUOTES retires it', async () => {
    const asha = user();
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 3 }), asha);
    await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
    expect(
      await errorOf(t.services.admin.changeStatus(g.id, { status: 'QUOTE_RECEIVED' }, ops)),
    ).toMatchObject({ statusCode: 422, reason: 'NO_ACTIVE_QUOTE' });
    await t.services.quotes.addQuote(g.id, quoteInput(), ops);
    const b = await t.services.quotes.respond(g.id, confirm(3), asha);
    await t.services.admin.changeStatus(
      g.id,
      { status: 'REQUESTING_QUOTES', note: 'Members found the fare too high' },
      ops,
    );
    const detail = await t.services.groups.getGroup(g.id, asha);
    expect(detail.activeQuote).toBeNull();
    expect(detail.myMembership?.quoteDecision).toBeNull();
    const [row] = await t.db
      .select()
      .from(schema.bookingRequests)
      .where(eq(schema.bookingRequests.id, b.id));
    expect(row!.status).toBe('CANCELLED');
  });

  it('CANCELLED cancels open confirmations', async () => {
    const asha = user();
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 3 }), asha);
    await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
    await t.services.quotes.addQuote(g.id, quoteInput(), ops);
    await t.services.quotes.respond(g.id, confirm(3), asha);
    await t.services.admin.changeStatus(g.id, { status: 'CANCELLED' }, ops);
    const [row] = await t.db.select().from(schema.bookingRequests);
    expect(row!.status).toBe('CANCELLED');
  });
});

describe('updateGroup', () => {
  it('refuses a booking deadline in the past (422 DEADLINE_IN_PAST)', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), user());
    const e = await errorOf(
      t.services.admin.updateGroup(
        g.id,
        UpdateGroupInput.parse({
          bookingDeadline: new Date(t.clock.now.getTime() - 1000).toISOString(),
        }),
        admin(),
      ),
    );
    expect(e).toMatchObject({ statusCode: 422, reason: 'DEADLINE_IN_PAST' });
    const ok = await t.services.admin.updateGroup(
      g.id,
      UpdateGroupInput.parse({ bookingDeadline: '2027-02-01T18:29:00.000Z' }),
      admin(),
    );
    expect(ok.bookingDeadline).toBe('2027-02-01T18:29:00.000Z');
  });

  it('refuses edits once the group is BOOKING_CONFIRMED or CANCELLED (422 GROUP_CLOSED)', async () => {
    const ops = admin();
    for (const status of ['BOOKING_CONFIRMED', 'CANCELLED'] as const) {
      const g = await t.services.groups.createGroup(
        createInput({ seats: 2, destinationCode: status === 'CANCELLED' ? 'BOM' : 'DEL' }),
        user(),
      );
      await t.db
        .update(schema.travelGroups)
        .set({ status })
        .where(eq(schema.travelGroups.id, g.id));
      const e = await errorOf(
        t.services.admin.updateGroup(g.id, UpdateGroupInput.parse({ title: 'Renamed' }), ops),
      );
      expect(e).toMatchObject({ statusCode: 422, reason: 'GROUP_CLOSED' });
      const [row] = await t.db
        .select()
        .from(schema.travelGroups)
        .where(eq(schema.travelGroups.id, g.id));
      expect(row!.title).not.toBe('Renamed');
    }
  });

  it('updates fields, bumps the version and re-evaluates the automatic status', async () => {
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), user());
    const after = await t.services.admin.updateGroup(
      g.id,
      UpdateGroupInput.parse({ minGroupSize: 2, targetGroupFare: 450_000, isDemo: true }),
      ops,
    );
    expect(after).toMatchObject({
      minGroupSize: 2,
      targetGroupFare: 450_000,
      isDemo: true,
      status: 'MIN_REACHED',
    });
    const [row] = await t.db.select().from(schema.travelGroups);
    expect(row!.version).toBeGreaterThan(1);
  });

  it('protects capacity and size rules', async () => {
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 5 }), user());
    expect(
      await errorOf(
        t.services.admin.updateGroup(g.id, UpdateGroupInput.parse({ targetSize: 4 }), ops),
      ),
    ).toMatchObject({ statusCode: 422, reason: 'TARGET_BELOW_SEATS_TAKEN' });
    expect(
      await errorOf(
        t.services.admin.updateGroup(g.id, UpdateGroupInput.parse({ minGroupSize: 9 }), ops),
      ),
    ).toMatchObject({ statusCode: 422, reason: 'MIN_ABOVE_TARGET' });
    expect(
      await errorOf(
        t.services.admin.updateGroup(
          g.id,
          UpdateGroupInput.parse({ bookingDeadline: '2027-03-10T10:00:00+05:30' }),
          ops,
        ),
      ),
    ).toMatchObject({ statusCode: 422, reason: 'DEADLINE_AFTER_TRAVEL' });
  });

  it('tracks the individual-fare basis and clears a stale one when the fare changes', async () => {
    const ops = admin();
    const g = await t.services.groups.createGroup(
      createInput({ referenceIndividualFare: 600_000 }),
      user(),
    );
    const withBasis = await t.services.admin.updateGroup(
      g.id,
      UpdateGroupInput.parse({
        estimatedIndividualFare: 580_000,
        individualFareBasis: 'Lowest fare seen on airline site, 2026-12-10',
        individualFareObservedAt: '2026-12-10',
      }),
      ops,
    );
    expect(withBasis).toMatchObject({
      individualFareBasis: 'Lowest fare seen on airline site, 2026-12-10',
      individualFareObservedAt: '2026-12-10',
      fareEstimateHasBasis: true,
    });
    const noBasis = await t.services.admin.updateGroup(
      g.id,
      UpdateGroupInput.parse({ estimatedIndividualFare: 590_000 }),
      ops,
    );
    expect(noBasis).toMatchObject({
      estimatedIndividualFare: 590_000,
      individualFareBasis: null,
      individualFareObservedAt: null,
      fareEstimateHasBasis: false,
    });
  });
});

describe('admin lists', () => {
  it('pages groups with a keyset cursor', async () => {
    const created: string[] = [];
    for (const dest of ['BOM', 'MAA', 'HYD', 'CCU', 'PNQ']) {
      t.clock.advance(1000);
      created.push(
        (await t.services.groups.createGroup(createInput({ destinationCode: dest }), user())).id,
      );
    }
    const p1 = await t.services.admin.listGroups({ limit: 2 });
    const p2 = await t.services.admin.listGroups({ limit: 2, cursor: p1.nextCursor! });
    const p3 = await t.services.admin.listGroups({ limit: 2, cursor: p2.nextCursor! });
    expect([...p1.groups, ...p2.groups, ...p3.groups].map((x) => x.id)).toEqual(
      [...created].reverse(),
    );
    expect(p3.nextCursor).toBeNull();
    expect((await t.services.admin.listGroups({ limit: 10, status: 'CANCELLED' })).groups).toEqual(
      [],
    );
    expect(
      (await errorOf(t.services.admin.listGroups({ limit: 2, cursor: 'garbage' }))).statusCode,
    ).toBe(400);
  });

  it('shows passengers with contact details and ID names to admins', async () => {
    const asha = user('Asha Rawat');
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 3 }), asha);
    await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
    await t.services.quotes.addQuote(g.id, quoteInput(), ops);
    await t.services.quotes.respond(g.id, confirm(3), asha);
    const { passengers } = await t.services.admin.passengers(g.id);
    expect(passengers).toEqual([
      expect.objectContaining({
        fullName: 'Asha Rawat',
        contactPhone: '+919876543210',
        seats: 3,
        quoteDecision: 'CONFIRM',
        status: 'ACTIVE',
        passengerNames: ['Asha Rawat', 'Asha Rawat B', 'Asha Rawat C'],
      }),
    ]);
  });
});
