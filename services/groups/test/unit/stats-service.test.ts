import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { RespondToQuoteInput } from '@ft/contracts';
import * as schema from '../../src/db/schema';
import { weekStarts } from '../../src/services/stats.service';
import { admin, createInput, names, quoteInput, setupServices, user } from '../helpers';

type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 3, defaultTargetSize: 8 } });
});
afterEach(async () => t.close());

describe('weekStarts', () => {
  it('returns the last N Mondays in IST, oldest first', () => {
    // Friday 2027-01-01 12:00 IST; Sunday 2027-01-03 23:00 IST is still the same week.
    expect(weekStarts(new Date('2027-01-01T06:30:00Z'), 3)).toEqual([
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(weekStarts(new Date('2027-01-03T17:30:00Z'), 1)).toEqual(['2026-12-28']);
    // Monday 2027-01-04 00:30 IST is a new week even though it is still Sunday in UTC.
    expect(weekStarts(new Date('2027-01-03T19:00:00Z'), 1)).toEqual(['2027-01-04']);
  });
});

describe('admin stats', () => {
  it('summarises groups, passengers, routes, conversion and weekly creation', async () => {
    const ops = admin();
    // 1) BLR→DEL, 3 seats: auto MIN_REACHED, then quoted and booked.
    const asha = user();
    const booked = await t.services.groups.createGroup(createInput({ seats: 3 }), asha);
    await t.services.admin.changeStatus(booked.id, { status: 'REQUESTING_QUOTES' }, ops);
    await t.services.quotes.addQuote(booked.id, quoteInput(), ops);
    await t.services.quotes.respond(
      booked.id,
      RespondToQuoteInput.parse({
        decision: 'CONFIRM',
        passengers: names(3),
        namesMatchGovernmentId: true,
      }),
      asha,
    );
    await t.services.admin.changeStatus(booked.id, { status: 'PASSENGER_CONFIRMATION' }, ops);
    await t.services.admin.changeStatus(booked.id, { status: 'BOOKING_CONFIRMED' }, ops);
    // 2) BLR→DEL another date, 2 seats, gathering.
    t.clock.advance(-8 * 86_400_000); // created last week
    await t.services.groups.createGroup(
      createInput({ travelDate: '2027-03-11', seats: 2 }),
      user(),
    );
    t.clock.advance(8 * 86_400_000);
    // 3) DEL→BOM 1 seat, reached minimum once (by admin edit), then cancelled.
    const cancelled = await t.services.groups.createGroup(
      createInput({ originCode: 'DEL', destinationCode: 'BOM', seats: 1 }),
      user(),
    );
    await t.services.admin.updateGroup(cancelled.id, { minGroupSize: 1 }, ops);
    await t.services.admin.changeStatus(cancelled.id, { status: 'CANCELLED' }, ops);
    // 4) MAA→HYD demo group with 7 seats: excluded unless asked for.
    const demo = await t.services.groups.createGroup(
      createInput({ originCode: 'MAA', destinationCode: 'HYD', seats: 7 }),
      user(),
    );
    await t.services.admin.updateGroup(demo.id, { isDemo: true }, ops);

    const stats = await t.services.stats.get({ includeDemo: false });
    expect(stats).toMatchObject({
      activeGroups: 1,
      totalGroups: 3,
      passengersGrouped: 3 + 2 + 1,
      conversion: { created: 3, reachedMinimum: 2, quoted: 1, booked: 1 },
      popularRoutes: [{ originCode: 'BLR', destinationCode: 'DEL', groups: 2, seats: 5 }],
    });
    expect(stats.groupsByStatus).toMatchObject({
      GATHERING: 1,
      BOOKING_CONFIRMED: 1,
      CANCELLED: 1,
      MIN_REACHED: 0,
    });
    expect(Object.keys(stats.groupsByStatus)).toHaveLength(7);
    expect(stats.groupsCreatedPerWeek).toHaveLength(8);
    expect(stats.groupsCreatedPerWeek.at(-1)).toEqual({ weekStart: '2026-12-28', count: 2 });
    expect(stats.groupsCreatedPerWeek.at(-2)).toEqual({ weekStart: '2026-12-21', count: 1 });

    const withDemo = await t.services.stats.get({ includeDemo: true });
    expect(withDemo.totalGroups).toBe(4);
    expect(withDemo.popularRoutes[0]).toMatchObject({ originCode: 'MAA', seats: 7 });
    const [demoRow] = await t.db
      .select()
      .from(schema.travelGroups)
      .where(eq(schema.travelGroups.id, demo.id));
    expect(demoRow!.isDemo).toBe(true);
  });

  it('returns zeros on an empty database', async () => {
    const stats = await t.services.stats.get({ includeDemo: false });
    expect(stats).toMatchObject({
      activeGroups: 0,
      totalGroups: 0,
      passengersGrouped: 0,
      popularRoutes: [],
      conversion: { created: 0, reachedMinimum: 0, quoted: 0, booked: 0 },
    });
    expect(stats.groupsCreatedPerWeek.every((w) => w.count === 0)).toBe(true);
  });
});
