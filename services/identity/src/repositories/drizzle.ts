import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { enqueueEvent, type Database, type Executor } from '@ft/platform';
import { consents, outboxEvents, refreshTokens, users } from '../db/schema';
import type {
  ConsentRepository,
  IdentityStore,
  OutboxRepository,
  RefreshTokenRepository,
  Repositories,
  UserRepository,
} from './types';

export const EVENT_SOURCE = 'identity';
/** Placeholder that no argon2 verify can ever match (not a PHC string). */
export const UNUSABLE_PASSWORD_HASH = '!erased';
/** Name shown in place of an erased user's name, in the users row and in old events. */
export const ERASED_NAME = 'Deleted user';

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
    async reserveLoginAttempt(id, now, { maxAttempts, lockUntil }) {
      const nowTs = sql`${now.toISOString()}::timestamptz`;
      // The WHERE admits only unlocked rows (no lock, or an expired one). An expired lock starts
      // a new cycle at 1; going past maxAttempts sets the lock and refuses this attempt.
      const rows = await db
        .update(users)
        .set({
          failedLoginCount: sql`case when ${users.lockedUntil} is not null then 1 else ${users.failedLoginCount} + 1 end`,
          lockedUntil: sql`case when ${users.lockedUntil} is null and ${users.failedLoginCount} + 1 > ${maxAttempts} then ${lockUntil.toISOString()}::timestamptz else null end`,
          updatedAt: now,
        })
        .where(
          and(
            eq(users.id, id),
            sql`(${users.lockedUntil} is null or ${users.lockedUntil} <= ${nowTs})`,
          ),
        )
        .returning({ lockedUntil: users.lockedUntil });
      return { allowed: rows.length === 1 && rows[0]!.lockedUntil === null };
    },
    async recordFailedLogin(id, now, { maxAttempts, lockUntil }) {
      const nowTs = sql`${now.toISOString()}::timestamptz`;
      // Keeps an active lock as it is; never resets the counter (it restarts when a lock expires).
      const rows = await db
        .update(users)
        .set({
          lockedUntil: sql`case when ${users.lockedUntil} > ${nowTs} then ${users.lockedUntil} else ${lockUntil.toISOString()}::timestamptz end`,
          updatedAt: now,
        })
        .where(and(eq(users.id, id), sql`${users.failedLoginCount} >= ${maxAttempts}`))
        .returning({ lockedUntil: users.lockedUntil });
      const lockedUntil = rows[0]?.lockedUntil ?? null;
      return { lockedUntil: lockedUntil && lockedUntil > now ? lockedUntil : null };
    },
    async resetFailedLoginsIfUnlocked(id, now) {
      const rows = await db
        .update(users)
        .set({ failedLoginCount: 0, lockedUntil: null, updatedAt: now })
        .where(
          and(
            eq(users.id, id),
            sql`(${users.lockedUntil} is null or ${users.lockedUntil} <= ${now.toISOString()}::timestamptz)`,
          ),
        )
        .returning({ id: users.id });
      return rows.length === 1;
    },
    async anonymise(id, now) {
      await db
        .update(users)
        .set({
          name: ERASED_NAME,
          email: `deleted+${id}@invalid`,
          phone: null,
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
      await db.insert(consents).values(c);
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
