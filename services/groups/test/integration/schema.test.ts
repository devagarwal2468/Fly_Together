import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@ft/platform/testing';
import { rowsOf, type Database } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { MIGRATIONS_FOLDER } from '../../src/db/migrations';

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb(schema, { migrationsFolder: MIGRATIONS_FOLDER }));
});
afterAll(async () => close());

async function insertGroup(overrides: Partial<typeof schema.travelGroups.$inferInsert> = {}) {
  const [g] = await db
    .insert(schema.travelGroups)
    .values({
      title: 'Bengaluru → Delhi',
      originCode: 'BLR',
      destinationCode: 'DEL',
      travelDate: '2027-03-10',
      minGroupSize: 10,
      targetSize: 40,
      seatsTaken: 2,
      memberCount: 1,
      bookingDeadline: new Date('2027-02-17T18:29:00Z'),
      status: 'GATHERING',
      createdBy: randomUUID(),
      ...overrides,
    })
    .returning();
  return g!;
}

/** drizzle wraps driver errors; the SQLSTATE lives on the cause. */
function sqlState(err: unknown): string | undefined {
  let e = err as { code?: string; cause?: unknown } | undefined;
  while (e) {
    if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
    e = e.cause as typeof e;
  }
  return undefined;
}

describe('groups schema (real migrations)', () => {
  it('creates every table the service owns', async () => {
    const r = rowsOf<{ table_name: string }>(
      await db.execute(
        sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`,
      ),
    ).map((x) => x.table_name);
    expect(r).toEqual(
      expect.arrayContaining([
        'travel_groups',
        'group_members',
        'airline_quotes',
        'booking_requests',
        'group_status_history',
        'idempotency_keys',
        'outbox_events',
      ]),
    );
  });

  it('defaults seats, version, demo flag and ids', async () => {
    const g = await insertGroup({ seatsTaken: undefined });
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(g.seatsTaken).toBe(0);
    expect(g.version).toBe(1);
    expect(g.isDemo).toBe(false);
    expect(g.travelDate).toBe('2027-03-10');
  });

  it('refuses to overbook a group (CHECK seats_taken <= target_size)', async () => {
    const g = await insertGroup({ minGroupSize: 2, targetSize: 3, seatsTaken: 3 });
    const err = await db
      .execute(sql`update travel_groups set seats_taken = seats_taken + 1 where id = ${g.id}`)
      .catch((e: unknown) => e);
    expect(sqlState(err)).toBe('23514');
  });

  it('refuses unknown statuses', async () => {
    const err = await insertGroup({ status: 'PARTY' }).catch((e: unknown) => e);
    expect(sqlState(err)).toBe('23514');
  });

  it('allows one ACTIVE membership per user and group, but re-joining after leaving', async () => {
    const g = await insertGroup();
    const userId = randomUUID();
    const member = {
      groupId: g.id,
      userId,
      displayName: 'Asha Rawat',
      seats: 1,
      status: 'LEFT',
    };
    await db.insert(schema.groupMembers).values(member);
    await db.insert(schema.groupMembers).values({ ...member, status: 'ACTIVE' });
    const err = await db
      .insert(schema.groupMembers)
      .values({ ...member, status: 'ACTIVE' })
      .catch((e: unknown) => e);
    expect(sqlState(err)).toBe('23505');
  });

  it('keeps one booking request per member and quote', async () => {
    const g = await insertGroup();
    const [m] = await db
      .insert(schema.groupMembers)
      .values({ groupId: g.id, userId: randomUUID(), displayName: 'A B', seats: 1 })
      .returning();
    const [q] = await db
      .insert(schema.airlineQuotes)
      .values({
        groupId: g.id,
        airline: 'IndiGo',
        farePerSeat: 450_000,
        validUntil: new Date('2027-01-01T00:00:00Z'),
        createdBy: randomUUID(),
      })
      .returning();
    const req = {
      groupId: g.id,
      memberId: m!.id,
      userId: m!.userId,
      quoteId: q!.id,
      seats: 1,
      farePerSeat: 450_000,
      groupFareTotal: 450_000,
      platformFeeTotal: 19_900,
      feeTax: 0,
      totalPayable: 469_900,
      status: 'CONFIRMED',
      paymentStatus: 'SIMULATED',
    };
    await db.insert(schema.bookingRequests).values(req);
    const err = await db
      .insert(schema.bookingRequests)
      .values(req)
      .catch((e: unknown) => e);
    expect(sqlState(err)).toBe('23505');
  });
});
