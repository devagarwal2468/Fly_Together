import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Database } from '@ft/platform';
import { silentLogger } from '@ft/platform/testing';
import { outboxEvents, users } from '../../src/db/schema';
import { createDrizzleStore } from '../../src/repositories/drizzle';
import { ensureAdmin } from '../../src/services/bootstrap-admin';
import { migratedTestDb } from '../support/db';
import { fakeHasher } from '../support/fakes';

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await migratedTestDb());
});
afterAll(async () => close());
beforeEach(async () => {
  await db.execute(sql`truncate users, refresh_tokens, consents, outbox_events cascade`);
});

const deps = () => ({
  store: createDrizzleStore(db),
  hasher: fakeHasher(),
  logger: silentLogger(),
});
const ADMIN = { email: 'Ops@Example.com', password: 'operations desk passphrase' };

describe('ensureAdmin', () => {
  it('creates the ADMIN once, then reports it exists', async () => {
    expect(await ensureAdmin(deps(), ADMIN)).toBe('created');
    expect(await ensureAdmin(deps(), ADMIN)).toBe('exists');
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: 'ops@example.com', role: 'ADMIN' });
    expect(rows[0]!.passwordHash).toBe(`fake$${ADMIN.password}`);
    expect(await db.select().from(outboxEvents)).toHaveLength(1);
  });

  it('never promotes or changes an existing non-admin account with that email', async () => {
    await db.insert(users).values({ email: 'ops@example.com', name: 'Someone', passwordHash: 'h' });
    expect(await ensureAdmin(deps(), ADMIN)).toBe('exists');
    const [row] = await db.select().from(users).where(eq(users.email, 'ops@example.com'));
    expect(row).toMatchObject({ role: 'USER', passwordHash: 'h' });
  });

  it('refuses a blocklisted admin password', async () => {
    await expect(
      ensureAdmin(deps(), { email: 'ops@example.com', password: 'adminadminadmin' }),
    ).rejects.toThrow(/ADMIN_PASSWORD/);
    expect(await db.select().from(users)).toHaveLength(0);
  });
});
