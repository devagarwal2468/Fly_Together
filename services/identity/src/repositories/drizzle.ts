import { and, asc, desc, eq, gt, isNotNull, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { enqueueEvent, type Database, type Executor } from '@ft/platform';
import {
  consents,
  loginThrottle,
  outboxEvents,
  phoneSendCounters,
  phoneVerifications,
  refreshTokens,
  users,
} from '../db/schema';
import type {
  ConsentRepository,
  IdentityStore,
  LoginThrottleRepository,
  OutboxRepository,
  PhoneSendCounterRepository,
  PhoneVerificationRepository,
  RefreshTokenRepository,
  Repositories,
  UserRepository,
} from './types';

export const EVENT_SOURCE = 'identity';
/** Placeholder that no argon2 verify can ever match (not a PHC string). */
export const UNUSABLE_PASSWORD_HASH = '!erased';
/** Name shown in place of an erased user's name, in the users row and in old events. */
export const ERASED_NAME = 'Deleted user';
export const VERIFIED_PHONE_UNIQUE = 'users_verified_phone_unique';

/** True for a Postgres unique violation (SQLSTATE 23505) on `constraint`, through drizzle's wrappers. */
function isUniqueViolation(err: unknown, constraint: string): boolean {
  let e = err as { code?: unknown; constraint?: unknown; cause?: unknown } | undefined;
  for (let depth = 0; e && depth < 5; depth++) {
    if (e.code === '23505') return e.constraint === constraint;
    e = e.cause as typeof e;
  }
  return false;
}

function userRepository(db: Executor): UserRepository {
  return {
    async insertIfEmailFree(u) {
      const rows = await db
        .insert(users)
        .values({ ...u, updatedAt: u.createdAt })
        .onConflictDoNothing({ target: users.email })
        .returning();
      return rows[0];
    },
    async findByEmail(email) {
      const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return rows[0];
    },
    async findById(id) {
      const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return rows[0];
    },
    async updateProfile(id, patch, now) {
      const rows = await db
        .update(users)
        .set({ ...patch, updatedAt: now })
        .where(and(eq(users.id, id), isNull(users.erasedAt)))
        .returning();
      return rows[0];
    },
    async findByVerifiedPhone(phone) {
      const rows = await db
        .select()
        .from(users)
        .where(
          and(eq(users.phone, phone), isNotNull(users.phoneVerifiedAt), isNull(users.erasedAt)),
        )
        .limit(1);
      return rows[0];
    },
    async markPhoneVerified(id, phone, now) {
      try {
        // A savepoint, so a lost race on the unique index does not abort the caller's transaction.
        return await db.transaction(async (sp) => {
          const rows = await sp
            .update(users)
            .set({ phone, phoneVerifiedAt: now, updatedAt: now })
            .where(and(eq(users.id, id), isNull(users.erasedAt)))
            .returning();
          return rows[0];
        });
      } catch (err) {
        if (isUniqueViolation(err, VERIFIED_PHONE_UNIQUE)) return undefined;
        throw err;
      }
    },
    async anonymise(id, now) {
      await db
        .update(users)
        .set({
          name: ERASED_NAME,
          email: `deleted+${id}@invalid`,
          phone: null,
          phoneVerifiedAt: null,
          homeCityCode: null,
          passwordHash: UNUSABLE_PASSWORD_HASH,
          failedLoginCount: 0,
          lockedUntil: null,
          erasedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, id));
    },
    async listActive({ cursor, limit }) {
      const conditions = [isNull(users.erasedAt)];
      if (cursor) {
        conditions.push(
          sql`(${users.createdAt}, ${users.id}) < (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`,
        );
      }
      return db
        .select()
        .from(users)
        .where(and(...conditions))
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(limit);
    },
    async stats(since) {
      const rows = await db
        .select({
          totalUsers: sql<number>`count(*)::int`,
          newUsersLast7Days: sql<number>`count(*) filter (where ${users.createdAt} >= ${since.toISOString()}::timestamptz)::int`,
          admins: sql<number>`count(*) filter (where ${users.role} = 'ADMIN')::int`,
        })
        .from(users)
        .where(isNull(users.erasedAt));
      return rows[0] ?? { totalUsers: 0, newUsersLast7Days: 0, admins: 0 };
    },
  };
}

function refreshTokenRepository(db: Executor): RefreshTokenRepository {
  return {
    async insert(t) {
      await db.insert(refreshTokens).values(t);
    },
    async findByHash(tokenHash) {
      const rows = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);
      return rows[0];
    },
    async revokeIfActive(id, now) {
      const rows = await db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });
      return rows.length === 1;
    },
    async setReplacedBy(id, replacedById) {
      await db.update(refreshTokens).set({ replacedById }).where(eq(refreshTokens.id, id));
    },
    async revokeFamily(familyId, now) {
      const rows = await db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });
      return rows.length;
    },
    async revokeAllForUser(userId, now) {
      const rows = await db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });
      return rows.length;
    },
    async revokeByHash(tokenHash, now) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)));
    },
  };
}

function consentRepository(db: Executor): ConsentRepository {
  return {
    async insert(c) {
      const [row] = await db.insert(consents).values(c).returning();
      if (!row) throw new Error('consent insert returned no row');
      return row;
    },
    async lockUser(userId) {
      await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`consent:${userId}`}))`);
    },
    async findActive(userId, purpose) {
      const rows = await db
        .select()
        .from(consents)
        .where(
          and(
            eq(consents.userId, userId),
            eq(consents.purpose, purpose),
            isNull(consents.withdrawnAt),
          ),
        )
        .orderBy(desc(consents.grantedAt))
        .limit(1);
      return rows[0];
    },
    async version(userId, purpose) {
      const [row] = await db
        .select({ n: sql<number>`(count(*) + count(${consents.withdrawnAt}))::int` })
        .from(consents)
        .where(and(eq(consents.userId, userId), eq(consents.purpose, purpose)));
      return row?.n ?? 0;
    },
    listForUser(userId) {
      return db
        .select()
        .from(consents)
        .where(eq(consents.userId, userId))
        .orderBy(asc(consents.grantedAt), asc(consents.purpose));
    },
    withdrawActive(userId, purpose, now) {
      return db
        .update(consents)
        .set({ withdrawnAt: now })
        .where(
          and(
            eq(consents.userId, userId),
            eq(consents.purpose, purpose),
            isNull(consents.withdrawnAt),
          ),
        )
        .returning();
    },
    async withdrawAllForUser(userId, now) {
      const rows = await db
        .update(consents)
        .set({ withdrawnAt: now })
        .where(and(eq(consents.userId, userId), isNull(consents.withdrawnAt)))
        .returning({ id: consents.id });
      return rows.length;
    },
  };
}

const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;

function loginThrottleRepository(db: Executor): LoginThrottleRepository {
  const unlocked = (now: Date) =>
    or(isNull(loginThrottle.lockedUntil), sql`${loginThrottle.lockedUntil} <= ${ts(now)}`);
  return {
    async reserve(key, now, { maxAttempts, windowStart, lockUntil }) {
      // ON CONFLICT updates only unlocked rows (setWhere); a locked row returns nothing. A row
      // whose window ended or whose lock expired starts a new window at 1.
      const fresh = sql`(login_throttle.locked_until is not null or login_throttle.window_started_at <= ${ts(windowStart)})`;
      const rows = await db
        .insert(loginThrottle)
        .values({ key, failedCount: 1, windowStartedAt: now, lockedUntil: null, updatedAt: now })
        .onConflictDoUpdate({
          target: loginThrottle.key,
          set: {
            failedCount: sql`case when ${fresh} then 1 else login_throttle.failed_count + 1 end`,
            windowStartedAt: sql`case when ${fresh} then ${ts(now)} else login_throttle.window_started_at end`,
            lockedUntil: sql`case when not ${fresh} and login_throttle.failed_count + 1 > ${maxAttempts} then ${ts(lockUntil)} else null end`,
            updatedAt: now,
          },
          setWhere: sql`login_throttle.locked_until is null or login_throttle.locked_until <= ${ts(now)}`,
        })
        .returning({ lockedUntil: loginThrottle.lockedUntil });
      return rows.length === 1 && rows[0]!.lockedUntil === null;
    },
    async recordFailure(key, now, { maxAttempts, lockUntil }) {
      // Keeps an active lock; never resets the counter (the window does that).
      const rows = await db
        .update(loginThrottle)
        .set({
          lockedUntil: sql`case when ${loginThrottle.lockedUntil} > ${ts(now)} then ${loginThrottle.lockedUntil} else ${ts(lockUntil)} end`,
          updatedAt: now,
        })
        .where(and(eq(loginThrottle.key, key), sql`${loginThrottle.failedCount} >= ${maxAttempts}`))
        .returning({ key: loginThrottle.key });
      return rows.length === 1;
    },
    async isLocked(key, now) {
      const rows = await db
        .select({ key: loginThrottle.key })
        .from(loginThrottle)
        .where(and(eq(loginThrottle.key, key), gt(loginThrottle.lockedUntil, now)))
        .limit(1);
      return rows.length === 1;
    },
    async resetIfUnlocked(key, now) {
      const rows = await db
        .update(loginThrottle)
        .set({ failedCount: 0, windowStartedAt: now, lockedUntil: null, updatedAt: now })
        .where(and(eq(loginThrottle.key, key), unlocked(now)))
        .returning({ key: loginThrottle.key });
      return rows.length === 1;
    },
    async purgeStale(before, now) {
      const rows = await db
        .delete(loginThrottle)
        .where(and(lt(loginThrottle.updatedAt, before), unlocked(now)))
        .returning({ key: loginThrottle.key });
      return rows.length;
    },
  };
}

function phoneVerificationRepository(db: Executor): PhoneVerificationRepository {
  return {
    async replaceIfCooledDown(row, cooldownStart) {
      const rows = await db
        .insert(phoneVerifications)
        .values({ ...row, attempts: 0 })
        .onConflictDoUpdate({
          target: phoneVerifications.userId,
          set: {
            phone: row.phone,
            codeHash: row.codeHash,
            attempts: 0,
            expiresAt: row.expiresAt,
            sentAt: row.sentAt,
          },
          setWhere: sql`phone_verifications.sent_at <= ${ts(cooldownStart)}`,
        })
        .returning({ userId: phoneVerifications.userId });
      return rows.length === 1;
    },
    async find(userId) {
      const rows = await db
        .select()
        .from(phoneVerifications)
        .where(eq(phoneVerifications.userId, userId))
        .limit(1);
      return rows[0];
    },
    async reserveAttempt(userId, now, maxAttempts) {
      const rows = await db
        .update(phoneVerifications)
        .set({ attempts: sql`${phoneVerifications.attempts} + 1` })
        .where(
          and(
            eq(phoneVerifications.userId, userId),
            gt(phoneVerifications.expiresAt, now),
            lt(phoneVerifications.attempts, maxAttempts),
          ),
        )
        .returning();
      return rows[0];
    },
    async deleteIfCurrent(userId, codeHash) {
      const rows = await db
        .delete(phoneVerifications)
        .where(
          and(eq(phoneVerifications.userId, userId), eq(phoneVerifications.codeHash, codeHash)),
        )
        .returning({ userId: phoneVerifications.userId });
      return rows.length === 1;
    },
    async deleteForUser(userId) {
      await db.delete(phoneVerifications).where(eq(phoneVerifications.userId, userId));
    },
    async purgeExpired(now) {
      const rows = await db
        .delete(phoneVerifications)
        .where(lte(phoneVerifications.expiresAt, now))
        .returning({ userId: phoneVerifications.userId });
      return rows.length;
    },
  };
}

function phoneSendCounterRepository(db: Executor): PhoneSendCounterRepository {
  return {
    async reserve(key, now, { max, windowStart }) {
      // A row whose window ended restarts at 1; otherwise it counts up while below max. A full
      // row is left untouched (setWhere) and returns nothing.
      const ended = sql`phone_send_counters.window_started_at <= ${ts(windowStart)}`;
      const rows = await db
        .insert(phoneSendCounters)
        .values({ key, sentCount: 1, windowStartedAt: now })
        .onConflictDoUpdate({
          target: phoneSendCounters.key,
          set: {
            sentCount: sql`case when ${ended} then 1 else phone_send_counters.sent_count + 1 end`,
            windowStartedAt: sql`case when ${ended} then ${ts(now)} else phone_send_counters.window_started_at end`,
          },
          setWhere: sql`${ended} or phone_send_counters.sent_count < ${max}`,
        })
        .returning({ key: phoneSendCounters.key });
      return rows.length === 1;
    },
    async purgeEnded(windowStart) {
      const rows = await db
        .delete(phoneSendCounters)
        .where(lte(phoneSendCounters.windowStartedAt, windowStart))
        .returning({ key: phoneSendCounters.key });
      return rows.length;
    },
  };
}

function outboxRepository(db: Executor): OutboxRepository {
  return {
    async scrubUser(userId) {
      // Identity's payloads are user.registered {userId, name, ...} and user.erased {userId, ...}:
      // the name is the only personal field.
      const rows = await db
        .update(outboxEvents)
        .set({
          payload: sql`jsonb_set(${outboxEvents.payload}, '{name}', to_jsonb(${ERASED_NAME}::text))`,
        })
        .where(
          and(
            sql`${outboxEvents.payload}->>'userId' = ${userId}`,
            sql`jsonb_exists(${outboxEvents.payload}, 'name')`,
          ),
        )
        .returning({ id: outboxEvents.id });
      return rows.length;
    },
  };
}

function repositories(db: Executor, clock: () => Date): Repositories {
  return {
    users: userRepository(db),
    refreshTokens: refreshTokenRepository(db),
    consents: consentRepository(db),
    loginThrottle: loginThrottleRepository(db),
    phoneVerifications: phoneVerificationRepository(db),
    phoneSendCounters: phoneSendCounterRepository(db),
    outbox: outboxRepository(db),
    events: {
      async publish(type, payload) {
        await enqueueEvent(db, EVENT_SOURCE, type, payload, clock());
      },
    },
  };
}

export function createDrizzleStore(
  db: Database,
  clock: () => Date = () => new Date(),
): IdentityStore {
  return {
    ...repositories(db, clock),
    transaction: (fn) => db.transaction((tx) => fn(repositories(tx, clock))),
  };
}
