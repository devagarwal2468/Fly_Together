import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createTestDb } from '@ft/platform/testing';
import type { Database } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { MIGRATIONS_FOLDER } from '../../src/db/migrations';
import {
  IDEMPOTENCY_KEY_TTL_MS,
  purgeIdempotencyKeys,
} from '../../src/repositories/idempotency-store';

/** F15: idempotency_keys rows older than 48 h are deleted. */
let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDb(schema, { migrationsFolder: MIGRATIONS_FOLDER }));
});
afterAll(async () => close());

const NOW = new Date('2027-01-03T00:00:00Z');
const HOUR = 3_600_000;

async function keyAt(createdAt: Date, completed = true) {
  const key = randomUUID();
  await db.insert(schema.idempotencyKeys).values({
    userId: randomUUID(),
    key,
    route: 'POST /groups',
    requestHash: 'a'.repeat(64),
    statusCode: completed ? 201 : null,
    responseBody: completed ? { ok: true } : null,
    createdAt,
  });
  return key;
}

describe('purgeIdempotencyKeys', () => {
  it('keeps keys for 48 hours and deletes older ones (completed or abandoned)', async () => {
    expect(IDEMPOTENCY_KEY_TTL_MS).toBe(48 * HOUR);
    const fresh = await keyAt(new Date(NOW.getTime() - 47 * HOUR));
    const oldDone = await keyAt(new Date(NOW.getTime() - 49 * HOUR));
    const oldAbandoned = await keyAt(new Date(NOW.getTime() - 72 * HOUR), false);

    const removed = await purgeIdempotencyKeys(
      db,
      new Date(NOW.getTime() - IDEMPOTENCY_KEY_TTL_MS),
    );
    expect(removed).toBe(2);
    const left = (await db.select().from(schema.idempotencyKeys)).map((r) => r.key);
    expect(left).toContain(fresh);
    expect(left).not.toContain(oldDone);
    expect(left).not.toContain(oldAbandoned);
  });
});
