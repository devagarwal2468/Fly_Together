import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Database } from '@ft/platform';
import { consents, users } from '../../src/db/schema';
import { migratedTestDb } from '../support/db';

let db: Database;
let close: () => Promise<void>;
let userId: string;
let consentId: string;

beforeAll(async () => {
  ({ db, close } = await migratedTestDb());
  const [u] = await db
    .insert(users)
    .values({ email: 'asha@example.com', name: 'Asha', passwordHash: 'x' })
    .returning();
  userId = u!.id;
  const [c] = await db
    .insert(consents)
    .values({ userId, purpose: 'account', policyVersion: 'v1', grantedAt: new Date() })
    .returning();
  consentId = c!.id;
});
afterAll(async () => close());

describe('migrations', () => {
  it('creates every table the service owns', async () => {
    const r = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`,
    );
    const names = (r as unknown as { rows: { table_name: string }[] }).rows.map(
      (x) => x.table_name,
    );
    expect(names).toEqual([
      'consents',
      'login_throttle',
      'outbox_events',
      'phone_send_counters',
      'phone_verifications',
      'refresh_tokens',
      'users',
    ]);
  });

  it('a verified phone number belongs to one account; unverified duplicates are allowed (F6)', async () => {
    const mk = (email: string, verified: boolean) =>
      db.insert(users).values({
        email,
        name: 'P',
        passwordHash: 'x',
        phone: '+919876543210',
        phoneVerifiedAt: verified ? new Date() : null,
      });
    await mk('p1@example.com', false);
    await mk('p2@example.com', false);
    await mk('p3@example.com', true);
    await expect(mk('p4@example.com', true)).rejects.toThrow();
  });

  it('enforces lowercase, unique emails', async () => {
    await expect(
      db.insert(users).values({ email: 'Mixed@Example.com', name: 'M', passwordHash: 'x' }),
    ).rejects.toThrow();
    await expect(
      db.insert(users).values({ email: 'asha@example.com', name: 'Dup', passwordHash: 'x' }),
    ).rejects.toThrow();
  });

  it('defaults role to USER and the failed-login counter to 0', async () => {
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    expect(u).toMatchObject({ role: 'USER', failedLoginCount: 0, lockedUntil: null });
  });

  describe('consents are append-only', () => {
    it('refuses to delete a consent row', async () => {
      await expect(db.delete(consents).where(eq(consents.id, consentId))).rejects.toThrow();
    });
    it('refuses to change anything except withdrawn_at', async () => {
      await expect(
        db.update(consents).set({ purpose: 'other' }).where(eq(consents.id, consentId)),
      ).rejects.toThrow();
    });
    it('allows withdrawing once, and never un-withdrawing or re-withdrawing', async () => {
      await db.update(consents).set({ withdrawnAt: new Date() }).where(eq(consents.id, consentId));
      await expect(
        db.update(consents).set({ withdrawnAt: null }).where(eq(consents.id, consentId)),
      ).rejects.toThrow();
      await expect(
        db.update(consents).set({ withdrawnAt: new Date() }).where(eq(consents.id, consentId)),
      ).rejects.toThrow();
    });
  });
});
