import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lte,
  ne,
  notInArray,
  sql,
  type SQL,
} from 'drizzle-orm';
import { enqueueEvent, rowsOf, type Executor } from '@ft/platform';
import { ALL_STATUSES, isOpenForJoining } from '@ft/domain';
import {
  airlineQuotes,
  bookingRequests,
  erasedUsers,
  groupMembers,
  userConsents,
  groupStatusHistory,
  travelGroups,
  type BookingRow,
} from '../db/schema';
import type {
  BookingRepository,
  BookingWithGroup,
  ConsentRepository,
  ErasedUserRepository,
  EventPublisher,
  GroupRepository,
  HistoryRepository,
  MemberRepository,
  QuoteRepository,
  Repositories,
  StatsRepository,
} from './types';

export const EVENT_SOURCE = 'groups';
export const JOINABLE_STATUSES = ALL_STATUSES.filter(isOpenForJoining);

const g = travelGroups;
const m = groupMembers;
const q = airlineQuotes;
const b = bookingRequests;

function first<T>(rows: T[], what: string): T {
  const row = rows[0];
  if (row === undefined) throw new Error(`${what}: no row returned`);
  return row;
}

export function groupRepository(db: Executor): GroupRepository {
  return {
    async insert(values) {
      return first(await db.insert(g).values(values).returning(), 'insert group');
    },
    async findById(id) {
      return (await db.select().from(g).where(eq(g.id, id)).limit(1))[0];
    },
    async findByIdForUpdate(id) {
      return (await db.select().from(g).where(eq(g.id, id)).limit(1).for('update'))[0];
    },
    async findByBookingIdForUpdate(bookingId) {
      // group_id never changes, so reading it from the request is not a lock-order inversion.
      const owner = sql`(select ${b.groupId} from ${b} where ${b.id} = ${bookingId})`;
      return (await db.select().from(g).where(eq(g.id, owner)).limit(1).for('update'))[0];
    },
    async findByIds(ids) {
      if (ids.length === 0) return [];
      return db
        .select()
        .from(g)
        .where(inArray(g.id, [...ids]));
    },
    async findOpenInWindow(w) {
      return db
        .select()
        .from(g)
        .where(
          and(
            eq(g.originCode, w.originCode),
            eq(g.destinationCode, w.destinationCode),
            gte(g.travelDate, w.fromDate),
            lte(g.travelDate, w.toDate),
            inArray(g.status, JOINABLE_STATUSES),
            gt(g.bookingDeadline, w.now),
          ),
        )
        .limit(200);
    },
    async featured(limit, now) {
      return db
        .select()
        .from(g)
        .where(
          and(
            inArray(g.status, JOINABLE_STATUSES),
            gt(g.bookingDeadline, now),
            sql`${g.seatsTaken} < ${g.targetSize}`,
          ),
        )
        .orderBy(desc(g.seatsTaken), asc(g.travelDate), asc(g.createdAt))
        .limit(limit);
    },
    async takeSeats(id, seats, now) {
      const rows = await db
        .update(g)
        .set({
          seatsTaken: sql`${g.seatsTaken} + ${seats}`,
          memberCount: sql`${g.memberCount} + 1`,
          version: sql`${g.version} + 1`,
          updatedAt: now,
        })
        .where(
          and(
            eq(g.id, id),
            sql`${g.seatsTaken} + ${seats} <= ${g.targetSize}`,
            inArray(g.status, JOINABLE_STATUSES),
            gt(g.bookingDeadline, now),
          ),
        )
        .returning();
      return rows[0];
    },
    async releaseSeats(id, seats, members, now) {
      return first(
        await db
          .update(g)
          .set({
            seatsTaken: sql`${g.seatsTaken} - ${seats}`,
            memberCount: sql`${g.memberCount} - ${members}`,
            version: sql`${g.version} + 1`,
            updatedAt: now,
          })
          .where(eq(g.id, id))
          .returning(),
        'release seats',
      );
    },
    async update(id, patch, now) {
      return first(
        await db
          .update(g)
          .set({ ...patch, version: sql`${g.version} + 1`, updatedAt: now })
          .where(eq(g.id, id))
          .returning(),
        'update group',
      );
    },
    async listPage({ status, after, limit }) {
      // Millisecond precision so the cursor (a JS Date) round-trips exactly.
      const createdMs = sql`date_trunc('milliseconds', ${g.createdAt})`;
      const conds: SQL[] = [];
      if (status) conds.push(eq(g.status, status));
      if (after) {
        conds.push(
          sql`(${createdMs}, ${g.id}) < (${after.createdAt}::timestamptz, ${after.id}::uuid)`,
        );
      }
      return db
        .select()
        .from(g)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(createdMs), desc(g.id))
        .limit(limit);
    },
    async lockRouteForCreation(key) {
      await db.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
    },
  };
}

export function memberRepository(db: Executor): MemberRepository {
  const active = (groupId: string) => and(eq(m.groupId, groupId), eq(m.status, 'ACTIVE'));
  return {
    async insert(values) {
      return first(await db.insert(m).values(values).returning(), 'insert member');
    },
    async findActive(groupId, userId) {
      return (
        await db
          .select()
          .from(m)
          .where(and(active(groupId), eq(m.userId, userId)))
          .limit(1)
      )[0];
    },
    async findById(id) {
      return (await db.select().from(m).where(eq(m.id, id)).limit(1))[0];
    },
    async listActive(groupId) {
      return db.select().from(m).where(active(groupId)).orderBy(asc(m.joinedAt), asc(m.id));
    },
    async listAll(groupId) {
      return db.select().from(m).where(eq(m.groupId, groupId)).orderBy(asc(m.joinedAt), asc(m.id));
    },
    async listActiveForUser(userId) {
      return db
        .select()
        .from(m)
        .where(and(eq(m.userId, userId), eq(m.status, 'ACTIVE')))
        .orderBy(desc(m.joinedAt));
    },
    async anonymiseUser(userId) {
      await db
        .update(m)
        .set({
          displayName: 'Deleted user',
          contactPhone: null,
          shareNameWithGroup: false,
          maxAcceptableFare: null,
        })
        .where(eq(m.userId, userId));
    },
    async countOpenGroupsForUser(userId) {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(m)
        .innerJoin(g, eq(g.id, m.groupId))
        .where(
          and(
            eq(m.userId, userId),
            eq(m.status, 'ACTIVE'),
            notInArray(g.status, ['BOOKING_CONFIRMED', 'CANCELLED']),
          ),
        );
      return Number(row?.n ?? 0);
    },
    async lockUser(userId) {
      await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`user:${userId}`}))`);
    },
    async activeUserIds(groupId) {
      const rows = await db
        .select({ userId: m.userId })
        .from(m)
        // An erased user can keep an ACTIVE membership (ticketed seats) but is never a recipient.
        .where(
          and(
            active(groupId),
            notInArray(m.userId, db.select({ userId: erasedUsers.userId }).from(erasedUsers)),
          ),
        )
        .orderBy(asc(m.joinedAt), asc(m.id));
      return rows.map((r) => r.userId);
    },
    async markLeft(id, now) {
      const rows = await db
        .update(m)
        .set({ status: 'LEFT', leftAt: now })
        .where(and(eq(m.id, id), eq(m.status, 'ACTIVE')))
        .returning();
      return rows[0];
    },
    async lastLeftAt(groupId, userId) {
      const [row] = await db
        .select({ leftAt: m.leftAt })
        .from(m)
        .where(and(eq(m.groupId, groupId), eq(m.userId, userId), eq(m.status, 'LEFT')))
        .orderBy(desc(m.leftAt))
        .limit(1);
      return row?.leftAt ?? undefined;
    },
    async markDropped(ids, now) {
      if (ids.length === 0) return [];
      return db
        .update(m)
        .set({ status: 'DROPPED', leftAt: now })
        .where(and(inArray(m.id, [...ids]), eq(m.status, 'ACTIVE')))
        .returning();
    },
    async setDecision(id, decision, now) {
      await db.update(m).set({ quoteDecision: decision, decidedAt: now }).where(eq(m.id, id));
    },
    async resetDecisions(groupId) {
      await db
        .update(m)
        .set({ quoteDecision: null, decidedAt: null })
        .where(and(eq(m.groupId, groupId), eq(m.status, 'ACTIVE')));
    },
  };
}

export function quoteRepository(db: Executor, clock: () => Date): QuoteRepository {
  /** Unexpired ACTIVE quotes. Reads never write: expired ones are just filtered out. */
  const live = () => and(eq(q.status, 'ACTIVE'), gt(q.validUntil, clock()));
  return {
    async insert(values) {
      return first(await db.insert(q).values(values).returning(), 'insert quote');
    },
    async findLatest(groupId) {
      return (
        await db
          .select()
          .from(q)
          .where(eq(q.groupId, groupId))
          .orderBy(desc(q.createdAt), desc(q.id))
          .limit(1)
      )[0];
    },
    async findActive(groupId) {
      return (
        await db
          .select()
          .from(q)
          .where(and(eq(q.groupId, groupId), live()))
          .limit(1)
      )[0];
    },
    async findActiveForGroups(groupIds) {
      if (groupIds.length === 0) return [];
      return db
        .select()
        .from(q)
        .where(and(inArray(q.groupId, [...groupIds]), live()));
    },
    async supersedeActive(groupId) {
      const rows = await db
        .update(q)
        .set({ status: 'SUPERSEDED' })
        .where(and(eq(q.groupId, groupId), eq(q.status, 'ACTIVE')))
        .returning();
      return rows[0];
    },
  };
}

const groupSummary = {
  title: g.title,
  originCode: g.originCode,
  destinationCode: g.destinationCode,
  travelDate: g.travelDate,
  status: g.status,
};

export function bookingRepository(db: Executor): BookingRepository {
  const cancelWhere = async (where: SQL | undefined, now: Date) =>
    db
      .update(b)
      .set({ status: 'CANCELLED', updatedAt: now })
      .where(and(where, eq(b.status, 'CONFIRMED')))
      .returning();
  const withGroups = async (where: SQL | undefined, limit: number): Promise<BookingWithGroup[]> => {
    const rows = await db
      .select({ booking: b, group: groupSummary })
      .from(b)
      .innerJoin(g, eq(g.id, b.groupId))
      .where(where)
      .orderBy(desc(b.createdAt), desc(b.id))
      .limit(limit);
    return rows.map((r) => ({ ...r.booking, group: r.group }));
  };
  return {
    async findById(id) {
      return (await db.select().from(b).where(eq(b.id, id)).limit(1))[0];
    },
    async findForMemberAndQuote(memberId, quoteId) {
      return (
        await db
          .select()
          .from(b)
          .where(and(eq(b.memberId, memberId), eq(b.quoteId, quoteId)))
          .limit(1)
      )[0];
    },
    async hasBookedForMember(memberId) {
      const rows = await db
        .select({ id: b.id })
        .from(b)
        .where(and(eq(b.memberId, memberId), eq(b.status, 'BOOKED')))
        .limit(1);
      return rows.length > 0;
    },
    async insert({ now, ...values }) {
      return first(
        await db
          .insert(b)
          .values({ ...values, createdAt: now, updatedAt: now })
          .returning(),
        'insert booking',
      );
    },
    async replace({ now, id, ...values }) {
      const rows = await db
        .update(b)
        .set({ ...values, updatedAt: now })
        .where(and(eq(b.id, id), ne(b.status, 'BOOKED')))
        .returning();
      return rows[0];
    },
    async setStatus(id, from, to, now) {
      const rows = await db
        .update(b)
        .set({ status: to, updatedAt: now })
        .where(and(eq(b.id, id), eq(b.status, from)))
        .returning();
      return rows[0];
    },
    cancelConfirmedForMember: (memberId, now) => cancelWhere(eq(b.memberId, memberId), now),
    cancelConfirmedForQuote: (quoteId, now) => cancelWhere(eq(b.quoteId, quoteId), now),
    cancelConfirmedForGroup: (groupId, now) => cancelWhere(eq(b.groupId, groupId), now),
    async listConfirmedOrBookedForQuote(quoteId) {
      return db
        .select()
        .from(b)
        .where(and(eq(b.quoteId, quoteId), inArray(b.status, ['CONFIRMED', 'BOOKED'])));
    },
    async markBooked(ids, now) {
      if (ids.length === 0) return;
      await db
        .update(b)
        .set({ status: 'BOOKED', updatedAt: now })
        .where(and(inArray(b.id, [...ids]), eq(b.status, 'CONFIRMED')));
    },
    async listForQuote(quoteId) {
      return db.select().from(b).where(eq(b.quoteId, quoteId));
    },
    listForUser: (userId) => withGroups(eq(b.userId, userId), 200),
    listAdmin: ({ status, groupId, limit }) =>
      withGroups(
        and(
          status ? eq(b.status, status) : undefined,
          groupId ? eq(b.groupId, groupId) : undefined,
        ),
        limit,
      ),
    async dropUnbookedNamesForUser(userId) {
      await db
        .update(b)
        .set({ passengerNames: null })
        .where(and(eq(b.userId, userId), ne(b.status, 'BOOKED')));
    },
    async withGroup(row: BookingRow) {
      const [grp] = await db.select(groupSummary).from(g).where(eq(g.id, row.groupId)).limit(1);
      if (!grp) throw new Error('booking without group');
      return { ...row, group: grp };
    },
  };
}

export function historyRepository(db: Executor): HistoryRepository {
  return {
    async insert(v) {
      return first(await db.insert(groupStatusHistory).values(v).returning(), 'insert history');
    },
    async listForGroup(groupId) {
      return db
        .select()
        .from(groupStatusHistory)
        .where(eq(groupStatusHistory.groupId, groupId))
        .orderBy(asc(groupStatusHistory.changedAt));
    },
  };
}

export function erasedUserRepository(db: Executor): ErasedUserRepository {
  return {
    async add(userId, now) {
      await db.insert(erasedUsers).values({ userId, erasedAt: now }).onConflictDoNothing();
    },
    async isErased(userId) {
      const rows = await db
        .select({ userId: erasedUsers.userId })
        .from(erasedUsers)
        .where(eq(erasedUsers.userId, userId))
        .limit(1);
      return rows.length > 0;
    },
  };
}

export function consentRepository(db: Executor): ConsentRepository {
  return {
    async isGranted(userId, purpose) {
      const rows = await db
        .select({ granted: userConsents.granted })
        .from(userConsents)
        .where(and(eq(userConsents.userId, userId), eq(userConsents.purpose, purpose)))
        .limit(1);
      return rows[0]?.granted ?? true;
    },
    async apply({ userId, purpose, granted, version, now }) {
      // Last writer by version wins: a stale or repeated change updates nothing.
      const rows = await db
        .insert(userConsents)
        .values({ userId, purpose, granted, version, updatedAt: now })
        .onConflictDoUpdate({
          target: [userConsents.userId, userConsents.purpose],
          set: { granted, version, updatedAt: now },
          setWhere: sql`${userConsents.version} < ${version}`,
        })
        .returning({ userId: userConsents.userId });
      return rows.length === 1;
    },
  };
}

export function eventPublisher(db: Executor, clock: () => Date): EventPublisher {
  return {
    async publish(type, payload) {
      await enqueueEvent(db, EVENT_SOURCE, type, payload, clock());
    },
  };
}

export function repositories(db: Executor, clock: () => Date): Repositories {
  return {
    groups: groupRepository(db),
    members: memberRepository(db),
    quotes: quoteRepository(db, clock),
    bookings: bookingRepository(db),
    history: historyRepository(db),
    erasedUsers: erasedUserRepository(db),
    consents: consentRepository(db),
    events: eventPublisher(db, clock),
  };
}

export function statsRepository(db: Executor): StatsRepository {
  const demoFilter = (includeDemo: boolean) => (includeDemo ? sql`true` : sql`g.is_demo = false`);
  return {
    async countsByStatus(includeDemo) {
      const rows = rowsOf<{ status: string; n: number }>(
        await db.execute(
          sql`select g.status, count(*)::int as n from travel_groups g where ${demoFilter(includeDemo)} group by g.status`,
        ),
      );
      return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
    },
    async passengersGrouped(includeDemo) {
      const rows = rowsOf<{ n: number }>(
        await db.execute(sql`select coalesce(sum(m.seats), 0)::int as n
          from group_members m join travel_groups g on g.id = m.group_id
          where m.status = 'ACTIVE' and ${demoFilter(includeDemo)}`),
      );
      return Number(rows[0]?.n ?? 0);
    },
    async popularRoutes(includeDemo, limit) {
      const rows = rowsOf<{
        origin_code: string;
        destination_code: string;
        groups: number;
        seats: number;
      }>(
        await db.execute(sql`select g.origin_code, g.destination_code, count(*)::int as groups,
            coalesce(sum(g.seats_taken), 0)::int as seats
          from travel_groups g
          where g.status <> 'CANCELLED' and ${demoFilter(includeDemo)}
          group by g.origin_code, g.destination_code
          order by seats desc, groups desc, g.origin_code, g.destination_code
          limit ${limit}`),
      );
      return rows.map((r) => ({
        originCode: r.origin_code,
        destinationCode: r.destination_code,
        groups: Number(r.groups),
        seats: Number(r.seats),
      }));
    },
    async countEverReached(statuses, includeDemo) {
      const list = sql.join(
        statuses.map((s) => sql`${s}`),
        sql`, `,
      );
      const rows = rowsOf<{ n: number }>(
        await db.execute(sql`select count(*)::int as n from travel_groups g
          where ${demoFilter(includeDemo)} and (
            g.status in (${list})
            or exists (select 1 from group_status_history h where h.group_id = g.id and h.to_status in (${list}))
          )`),
      );
      return Number(rows[0]?.n ?? 0);
    },
    async createdSince(since, includeDemo) {
      const rows = await db
        .select({ createdAt: g.createdAt })
        .from(g)
        .where(and(gte(g.createdAt, since), includeDemo ? undefined : eq(g.isDemo, false)));
      return rows.map((r) => r.createdAt);
    },
  };
}

/**
 * Records status EXPIRED on ACTIVE quotes past valid_until (hourly job in main.ts). Purely
 * bookkeeping: reads already hide expired quotes and write paths refuse them.
 */
export async function expireStaleQuotes(db: Executor, now: Date): Promise<number> {
  const rows = await db
    .update(airlineQuotes)
    .set({ status: 'EXPIRED' })
    .where(and(eq(airlineQuotes.status, 'ACTIVE'), lte(airlineQuotes.validUntil, now)))
    .returning({ id: airlineQuotes.id });
  return rows.length;
}
