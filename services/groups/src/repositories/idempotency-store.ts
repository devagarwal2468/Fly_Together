import { and, eq, isNull, lt } from 'drizzle-orm';
import type { Database } from '@ft/platform';
import { idempotencyKeys } from '../db/schema';
import type { IdempotencyStore, ReserveResult } from '../services/idempotency';

/** Stored keys (and their response bodies) are kept this long, then purged (security review F15). */
export const IDEMPOTENCY_KEY_TTL_MS = 48 * 3_600_000;

/** Deletes every key created before `before` (completed or abandoned). Returns how many. */
export async function purgeIdempotencyKeys(db: Database, before: Date): Promise<number> {
  const rows = await db
    .delete(idempotencyKeys)
    .where(lt(idempotencyKeys.createdAt, before))
    .returning({ key: idempotencyKeys.key });
  return rows.length;
}

/** A reservation still unanswered after this long is treated as abandoned (crashed request). */
const STALE_RESERVATION_MS = 5 * 60_000;

export function drizzleIdempotencyStore(
  db: Database,
  clock: () => Date = () => new Date(),
): IdempotencyStore {
  const where = (userId: string, key: string) =>
    and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key));

  async function tryInsert(userId: string, key: string, route: string, requestHash: string) {
    const rows = await db
      .insert(idempotencyKeys)
      .values({ userId, key, route, requestHash, createdAt: clock() })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    return rows.length === 1;
  }

  return {
    async reserve(userId, key, route, requestHash): Promise<ReserveResult> {
      if (await tryInsert(userId, key, route, requestHash)) return { kind: 'new' };
      const staleBefore = new Date(clock().getTime() - STALE_RESERVATION_MS);
      const removed = await db
        .delete(idempotencyKeys)
        .where(
          and(
            where(userId, key),
            eq(idempotencyKeys.requestHash, requestHash),
            isNull(idempotencyKeys.statusCode),
            lt(idempotencyKeys.createdAt, staleBefore),
          ),
        )
        .returning({ key: idempotencyKeys.key });
      if (removed.length > 0 && (await tryInsert(userId, key, route, requestHash))) {
        return { kind: 'new' };
      }
      const [row] = await db.select().from(idempotencyKeys).where(where(userId, key)).limit(1);
      if (!row) return { kind: 'in-progress' };
      if (row.requestHash !== requestHash) return { kind: 'mismatch' };
      if (row.statusCode == null) return { kind: 'in-progress' };
      return { kind: 'replay', statusCode: row.statusCode, body: row.responseBody };
    },
    async complete(userId, key, statusCode, body) {
      await db
        .update(idempotencyKeys)
        .set({ statusCode, responseBody: body })
        .where(where(userId, key));
    },
    async release(userId, key) {
      await db.delete(idempotencyKeys).where(where(userId, key));
    },
  };
}
