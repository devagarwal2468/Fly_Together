import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { AuthResult, RegisterInput } from '@ft/contracts';
import { AppError, type Database } from '@ft/platform';
import { consents, outboxEvents, refreshTokens, users } from '../../src/db/schema';
import { createDrizzleStore } from '../../src/repositories/drizzle';
import { createAccountService, type AccountService } from '../../src/services/account-service';
import { createAuthService, type AuthService } from '../../src/services/auth-service';
import { migratedTestDb } from '../support/db';
import { fakeClock, fakeHasher, MINUTE, testIssuer, testKeys } from '../support/fakes';

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await migratedTestDb());
});
afterAll(async () => close());

const keys = testKeys();
let clock: ReturnType<typeof fakeClock>;
let auth: AuthService;
let account: AccountService;
let asha: AuthResult;
let ravi: AuthResult;

const PASSWORD = 'monsoon kites over the ghats';
const input = (over: Partial<RegisterInput>): RegisterInput => ({
  name: 'Asha Rawat',
  email: 'asha@example.com',
  password: PASSWORD,
  acceptTerms: true,
  ...over,
});

beforeEach(async () => {
  await db.execute(
    sql`truncate users, refresh_tokens, consents, outbox_events, login_throttle cascade`,
  );
  clock = fakeClock();
  const store = createDrizzleStore(db, clock);
  auth = await createAuthService({
    store,
    hasher: fakeHasher(),
    tokens: testIssuer(keys.privateKey, clock),
    clock,
    refreshTokenTtlDays: 30,
    policyVersion: '2026-12-12',
  });
  account = createAccountService({ store, auth, clock, policyVersion: '2026-12-12' });
  asha = await auth.register(input({}), { ipHash: null });
  ravi = await auth.register(input({ name: 'Ravi Kumar', email: 'ravi@example.com' }), {
    ipHash: null,
  });
});

async function appError(p: Promise<unknown>): Promise<AppError> {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(AppError);
  return e as AppError;
}

describe('profile', () => {
  it('returns the caller profile', async () => {
    expect(await account.getProfile(asha.user.id)).toEqual(asha.user);
  });

  it('updates name, phone and a known home city (code normalised to upper case)', async () => {
    clock.advance(MINUTE);
    const u = await account.updateProfile(asha.user.id, {
      name: 'Asha R',
      phone: '+919876543210',
      homeCityCode: 'pat',
    });
    expect(u).toMatchObject({ name: 'Asha R', phone: '+919876543210', homeCityCode: 'PAT' });
    const [row] = await db.select().from(users).where(eq(users.id, asha.user.id));
    expect(row!.updatedAt.getTime()).toBe(clock().getTime());
  });

  it('clears nullable fields with null', async () => {
    await account.updateProfile(asha.user.id, { phone: '+919876543210', homeCityCode: 'DEL' });
    const u = await account.updateProfile(asha.user.id, { phone: null, homeCityCode: null });
    expect(u).toMatchObject({ phone: null, homeCityCode: null });
  });

  it('rejects an unknown home city with 400', async () => {
    const e = await appError(account.updateProfile(asha.user.id, { homeCityCode: 'XYZ' }));
    expect(e.statusCode).toBe(400);
    expect(e.details).toEqual([{ path: 'homeCityCode', message: 'Unknown city code' }]);
  });

  it('treats an unknown or erased account as unauthenticated', async () => {
    expect((await appError(account.getProfile(crypto.randomUUID()))).statusCode).toBe(401);
    await account.erase(asha.user.id, PASSWORD);
    expect((await appError(account.getProfile(asha.user.id))).statusCode).toBe(401);
    expect(
      (await appError(account.updateProfile(asha.user.id, { name: 'Back Again' }))).statusCode,
    ).toBe(401);
  });
});

describe('consents', () => {
  it('lists only the caller’s consents', async () => {
    const list = await account.listConsents(asha.user.id);
    expect(list.map((c) => c.purpose).sort()).toEqual(['account', 'group-booking-data-sharing']);
    const ashaIds = new Set(list.map((c) => c.id));
    const raviList = await account.listConsents(ravi.user.id);
    expect(raviList.some((c) => ashaIds.has(c.id))).toBe(false);
  });

  it('withdraws data-sharing consent for the caller only', async () => {
    clock.advance(MINUTE);
    const c = await account.withdrawConsent(asha.user.id, 'group-booking-data-sharing');
    expect(c).toMatchObject({
      purpose: 'group-booking-data-sharing',
      withdrawnAt: clock().toISOString(),
    });
    const raviRows = await db.select().from(consents).where(eq(consents.userId, ravi.user.id));
    expect(raviRows.every((r) => r.withdrawnAt === null)).toBe(true);
  });

  it('is idempotent: withdrawing again returns the existing withdrawal', async () => {
    const first = await account.withdrawConsent(asha.user.id, 'group-booking-data-sharing');
    clock.advance(MINUTE);
    const again = await account.withdrawConsent(asha.user.id, 'group-booking-data-sharing');
    expect(again).toEqual(first);
  });

  it('refuses to withdraw account consent: 422 USE_ACCOUNT_DELETION', async () => {
    const e = await appError(account.withdrawConsent(asha.user.id, 'account'));
    expect(e.statusCode).toBe(422);
    expect(e.reason).toBe('USE_ACCOUNT_DELETION');
    const rows = await db.select().from(consents).where(eq(consents.userId, asha.user.id));
    expect(rows.every((r) => r.withdrawnAt === null)).toBe(true);
  });
});

// F8d: consent changes reach other services through the outbox, with a version per
// (user, purpose) so consumers can apply them in order whatever order they arrive in.
describe('consent change events', () => {
  const consentEvents = async () =>
    (await db.select().from(outboxEvents))
      .filter((e) => e.type.startsWith('user.consent_'))
      .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
      .map((e) => ({ type: e.type, source: e.source, payload: e.payload }));
  const DATA = 'group-booking-data-sharing' as const;

  it('emits user.consent_withdrawn (version 2) in the same transaction, once', async () => {
    await account.withdrawConsent(asha.user.id, DATA);
    clock.advance(MINUTE);
    await account.withdrawConsent(asha.user.id, DATA);
    expect(await consentEvents()).toEqual([
      {
        type: 'user.consent_withdrawn',
        source: 'identity',
        payload: { userId: asha.user.id, purpose: DATA, version: 2 },
      },
    ]);
  });

  it('grants again with a new append-only record and emits user.consent_granted (version 3)', async () => {
    const before = await account.listConsents(asha.user.id);
    clock.advance(MINUTE);
    await account.withdrawConsent(asha.user.id, DATA);
    clock.advance(MINUTE);
    const granted = await account.grantConsent(asha.user.id, DATA, { ipHash: 'h'.repeat(64) });
    expect(granted.created).toBe(true);
    expect(granted.consent).toMatchObject({
      purpose: DATA,
      grantedAt: clock().toISOString(),
      withdrawnAt: null,
      policyVersion: '2026-12-12',
    });
    const after = await account.listConsents(asha.user.id);
    expect(after).toHaveLength(before.length + 1);
    // The earlier record keeps its withdrawal (append-only history).
    expect(after.filter((c) => c.purpose === DATA && c.withdrawnAt !== null)).toHaveLength(1);
    expect(
      (await consentEvents()).map((e) => [e.type, (e.payload as { version: number }).version]),
    ).toEqual([
      ['user.consent_withdrawn', 2],
      ['user.consent_granted', 3],
    ]);
    // Withdrawing the new grant continues the sequence.
    clock.advance(MINUTE);
    await account.withdrawConsent(asha.user.id, DATA);
    expect((await consentEvents()).at(-1)).toMatchObject({
      type: 'user.consent_withdrawn',
      payload: { version: 4 },
    });
  });

  it('granting an active consent changes nothing and emits nothing', async () => {
    const r = await account.grantConsent(asha.user.id, DATA, { ipHash: null });
    expect(r.created).toBe(false);
    const acct = await account.grantConsent(asha.user.id, 'account', { ipHash: null });
    expect(acct.created).toBe(false);
    expect(await consentEvents()).toEqual([]);
    expect(await account.listConsents(asha.user.id)).toHaveLength(2);
  });

  it('refuses to grant for an erased account', async () => {
    await account.erase(asha.user.id, PASSWORD);
    const e = await appError(account.grantConsent(asha.user.id, DATA, { ipHash: null }));
    expect(e.statusCode).toBe(401);
  });
});

describe('erasure', () => {
  it('rejects a wrong password with 401 and changes nothing', async () => {
    const e = await appError(account.erase(asha.user.id, 'not my password at all'));
    expect(e.statusCode).toBe(401);
    expect(await account.getProfile(asha.user.id)).toEqual(asha.user);
  });

  it('counts wrong passwords toward the lockout like login does', async () => {
    for (let i = 0; i < 4; i++) await appError(account.erase(asha.user.id, 'wrong wrong wrong'));
    const e = await appError(account.erase(asha.user.id, 'wrong wrong wrong'));
    expect(e.statusCode).toBe(429);
    expect(e.reason).toBe('TOO_MANY_ATTEMPTS');
  });

  it('anonymises the user, revokes tokens, withdraws consents and emits user.erased', async () => {
    await auth.login({ email: 'asha@example.com', password: PASSWORD });
    clock.advance(MINUTE);
    await account.erase(asha.user.id, PASSWORD);

    const [row] = await db.select().from(users).where(eq(users.id, asha.user.id));
    expect(row).toMatchObject({
      name: 'Deleted user',
      email: `deleted+${asha.user.id}@invalid`,
      phone: null,
      homeCityCode: null,
      erasedAt: clock(),
    });
    expect(row!.passwordHash).not.toContain(PASSWORD);
    expect(row!.passwordHash.startsWith('$argon2')).toBe(false);

    const tokens = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.userId, asha.user.id));
    expect(tokens.length).toBe(2);
    expect(tokens.every((t) => t.revokedAt !== null)).toBe(true);

    const cs = await db.select().from(consents).where(eq(consents.userId, asha.user.id));
    expect(cs).toHaveLength(2); // rows kept as evidence
    expect(cs.every((c) => c.withdrawnAt !== null)).toBe(true);

    const events = await db.select().from(outboxEvents).where(eq(outboxEvents.type, 'user.erased'));
    expect(events).toHaveLength(1);
    expect(events[0]!.payload).toEqual({ userId: asha.user.id, recipientUserIds: [] });
  });

  // F8a: user.registered carries the name; it must not survive erasure in the outbox, published
  // or not. Other users' events are left alone.
  it("scrubs the user's name from their outbox events, published or pending", async () => {
    await db
      .update(outboxEvents)
      .set({ publishedAt: clock() })
      .where(sql`${outboxEvents.payload}->>'userId' = ${asha.user.id}`);
    await account.erase(asha.user.id, PASSWORD);
    const rows = await db.select().from(outboxEvents);
    const ashaRows = rows.filter((r) => (r.payload as { userId: string }).userId === asha.user.id);
    expect(ashaRows.map((r) => r.type).sort()).toEqual(['user.erased', 'user.registered']);
    expect(JSON.stringify(ashaRows)).not.toContain('Asha');
    expect(ashaRows.find((r) => r.type === 'user.registered')!.payload).toEqual({
      userId: asha.user.id,
      name: 'Deleted user',
      recipientUserIds: [asha.user.id],
    });
    const raviRow = rows.find((r) => (r.payload as { userId: string }).userId === ravi.user.id);
    expect(raviRow!.payload).toMatchObject({ name: 'Ravi Kumar' });
  });

  it('frees the email, blocks old credentials, and leaves other users untouched', async () => {
    await account.erase(asha.user.id, PASSWORD);
    const login = await appError(auth.login({ email: 'asha@example.com', password: PASSWORD }));
    expect(login.statusCode).toBe(401);
    expect((await appError(auth.refresh(asha.refreshToken))).statusCode).toBe(401);
    const again = await auth.register(input({}), { ipHash: null });
    expect(again.user.id).not.toBe(asha.user.id);
    expect((await auth.refresh(ravi.refreshToken)).user.id).toBe(ravi.user.id);
  });

  it('cannot be repeated on an already erased account', async () => {
    await account.erase(asha.user.id, PASSWORD);
    expect((await appError(account.erase(asha.user.id, PASSWORD))).statusCode).toBe(401);
  });
});
