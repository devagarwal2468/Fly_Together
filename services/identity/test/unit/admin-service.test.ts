import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { UserDto } from '@ft/contracts';
import { AppError, type Database } from '@ft/platform';
import { users } from '../../src/db/schema';
import { createDrizzleStore } from '../../src/repositories/drizzle';
import { createAdminService, type AdminService } from '../../src/services/admin-service';
import { migratedTestDb } from '../support/db';
import { DAY, fakeClock } from '../support/fakes';

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await migratedTestDb());
});
afterAll(async () => close());

let clock: ReturnType<typeof fakeClock>;
let admin: AdminService;

async function seed(n: number, opts: { sameInstant?: boolean } = {}) {
  const base = clock().getTime() - 20 * DAY;
  for (let i = 0; i < n; i++) {
    await db.insert(users).values({
      email: `user${i}@example.com`,
      name: `User ${i}`,
      passwordHash: 'secret-hash-value',
      createdAt: new Date(opts.sameInstant ? base : base + i * DAY),
    });
  }
}

beforeEach(async () => {
  await db.execute(sql`truncate users, refresh_tokens, consents, outbox_events cascade`);
  clock = fakeClock();
  admin = createAdminService({ store: createDrizzleStore(db, clock), clock });
});

async function walk(limit: number): Promise<UserDto[][]> {
  const pages: UserDto[][] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 50; guard++) {
    const page = await admin.listUsers({ limit, ...(cursor ? { cursor } : {}) });
    pages.push(page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return pages;
}

describe('admin user list', () => {
  it('pages newest first with a keyset cursor and no duplicates or gaps', async () => {
    await seed(7);
    const pages = await walk(3);
    expect(pages.map((p) => p.length)).toEqual([3, 3, 1]);
    const emails = pages.flat().map((u) => u.email);
    expect(emails).toEqual([6, 5, 4, 3, 2, 1, 0].map((i) => `user${i}@example.com`));
  });

  it('breaks ties on identical created_at by id', async () => {
    await seed(5, { sameInstant: true });
    const ids = (await walk(2)).flat().map((u) => u.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect([...ids].sort().reverse()).toEqual(ids);
  });

  it('returns nextCursor null on the last page', async () => {
    await seed(2);
    const page = await admin.listUsers({ limit: 5 });
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
  });

  it('returns UserDto objects only (no password hash or lockout fields)', async () => {
    await seed(1);
    const page = await admin.listUsers({ limit: 5 });
    expect(Object.keys(page.items[0]!).sort()).toEqual(
      [
        'createdAt',
        'email',
        'homeCityCode',
        'id',
        'name',
        'phone',
        'phoneVerifiedAt',
        'role',
      ].sort(),
    );
    expect(JSON.stringify(page)).not.toContain('secret-hash-value');
  });

  it('rejects a malformed or tampered cursor with 400', async () => {
    for (const cursor of [
      'not-base64-json',
      Buffer.from('{"t":"x","i":"y"}').toString('base64url'),
    ]) {
      const e = await admin.listUsers({ limit: 5, cursor }).catch((err: unknown) => err);
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).statusCode).toBe(400);
    }
  });

  it('excludes erased accounts', async () => {
    await seed(2);
    await db
      .update(users)
      .set({ erasedAt: new Date() })
      .where(eq(users.email, 'user0@example.com'));
    const page = await admin.listUsers({ limit: 5 });
    expect(page.items.map((u) => u.email)).toEqual(['user1@example.com']);
  });
});

describe('admin stats', () => {
  it('counts total, last-7-days and admins, ignoring erased accounts', async () => {
    await seed(10); // created 20..11 days ago
    const now = clock().getTime();
    await db.insert(users).values([
      { email: 'new1@example.com', name: 'N1', passwordHash: 'x', createdAt: new Date(now - DAY) },
      {
        email: 'new2@example.com',
        name: 'N2',
        passwordHash: 'x',
        createdAt: new Date(now - 6 * DAY),
        role: 'ADMIN',
      },
      {
        email: 'gone@example.com',
        name: 'G',
        passwordHash: 'x',
        createdAt: new Date(now - DAY),
        erasedAt: new Date(now),
      },
    ]);
    expect(await admin.stats()).toEqual({ totalUsers: 12, newUsersLast7Days: 2, admins: 1 });
  });
});
