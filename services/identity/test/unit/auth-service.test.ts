import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { AuthResult, type RegisterInput } from '@ft/contracts';
import { AppError, ConflictError, createLocalVerifier, rowsOf, type Database } from '@ft/platform';
import { consents, outboxEvents, refreshTokens, users } from '../../src/db/schema';
import { createDrizzleStore } from '../../src/repositories/drizzle';
import type { IdentityStore } from '../../src/repositories/types';
import { createAuthService, type AuthService } from '../../src/services/auth-service';
import { migratedTestDb } from '../support/db';
import { DAY, fakeClock, fakeHasher, MINUTE, testIssuer, testKeys } from '../support/fakes';

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await migratedTestDb());
});
afterAll(async () => close());

const keys = testKeys();
const verifyToken = createLocalVerifier(keys.publicKey);
let clock: ReturnType<typeof fakeClock>;
let hasher: ReturnType<typeof fakeHasher>;
let auth: AuthService;

async function build(store?: IdentityStore) {
  return createAuthService({
    store: store ?? createDrizzleStore(db, clock),
    hasher,
    tokens: testIssuer(keys.privateKey, clock),
    clock,
    refreshTokenTtlDays: 30,
    policyVersion: '2026-12-12',
  });
}

beforeEach(async () => {
  await db.execute(
    sql`truncate users, refresh_tokens, consents, outbox_events, login_throttle cascade`,
  );
  clock = fakeClock();
  hasher = fakeHasher();
  auth = await build();
});

const PASSWORD = 'monsoon kites over the ghats';
const input = (over: Partial<RegisterInput> = {}): RegisterInput => ({
  name: 'Asha Rawat',
  email: 'asha@example.com',
  password: PASSWORD,
  acceptTerms: true,
  ...over,
});
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

async function expectAppError(p: Promise<unknown>, status: number, code: string, reason?: string) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  const e = err as AppError;
  expect(e.statusCode).toBe(status);
  expect(e.code).toBe(code);
  if (reason) expect(e.reason).toBe(reason);
  return e;
}

describe('register', () => {
  it('creates a USER and returns a valid AuthResult', async () => {
    const r = await auth.register(input({ phone: '+919876543210' }), { ipHash: null });
    expect(AuthResult.parse(r)).toEqual(r);
    expect(r.user).toMatchObject({
      name: 'Asha Rawat',
      email: 'asha@example.com',
      phone: '+919876543210',
      homeCityCode: null,
      role: 'USER',
    });
    expect(await verifyToken(r.accessToken)).toEqual({
      sub: r.user.id,
      role: 'USER',
      name: 'Asha Rawat',
      pv: false, // F6: a new account has no verified phone
    });
    expect(new Date(r.accessTokenExpiresAt).getTime()).toBe(
      Math.floor(clock().getTime() / 1000) * 1000 + 900_000,
    );
    expect(new Date(r.refreshTokenExpiresAt).getTime()).toBe(clock().getTime() + 30 * DAY);
  });

  it('stores only the password hash from the hasher', async () => {
    const r = await auth.register(input(), { ipHash: null });
    const [row] = await db.select().from(users).where(eq(users.id, r.user.id));
    expect(row!.passwordHash).toBe(`fake$${PASSWORD}`);
  });

  it('issues a 32-byte base64url refresh token and stores only its sha256 hex', async () => {
    const r = await auth.register(input(), { ipHash: null });
    expect(r.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(r.refreshToken, 'base64url')).toHaveLength(32);
    const rows = await db.select().from(refreshTokens);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(sha256(r.refreshToken));
    expect(JSON.stringify(rows)).not.toContain(r.refreshToken);
  });

  it('records account and data-sharing consents with the policy version and ip hash', async () => {
    const r = await auth.register(input(), { ipHash: 'a'.repeat(64) });
    const rows = await db.select().from(consents).where(eq(consents.userId, r.user.id));
    expect(rows.map((c) => c.purpose).sort()).toEqual(['account', 'group-booking-data-sharing']);
    for (const c of rows) {
      expect(c.policyVersion).toBe('2026-12-12');
      expect(c.ipHash).toBe('a'.repeat(64));
      expect(c.withdrawnAt).toBeNull();
      expect(c.grantedAt.getTime()).toBe(clock().getTime());
    }
  });

  it('enqueues user.registered in the outbox', async () => {
    const r = await auth.register(input(), { ipHash: null });
    const events = await db.select().from(outboxEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'user.registered',
      source: 'identity',
      payload: { userId: r.user.id, name: 'Asha Rawat', recipientUserIds: [r.user.id] },
    });
  });

  it('rejects a duplicate email with 409 EMAIL_TAKEN and writes nothing new', async () => {
    await auth.register(input(), { ipHash: null });
    const e = await expectAppError(
      auth.register(input({ name: 'Other Person' }), { ipHash: null }),
      409,
      'CONFLICT',
      'EMAIL_TAKEN',
    );
    expect(e).toBeInstanceOf(ConflictError);
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await db.select().from(consents)).toHaveLength(2);
    expect(await db.select().from(outboxEvents)).toHaveLength(1);
  });

  it.each([
    ['a blocklisted password', 'passwordpassword'],
    ['a password containing the email local part', 'my handle is asha forever'],
  ])('rejects %s with 400 before creating anything', async (_label, password) => {
    await expectAppError(
      auth.register(input({ password }), { ipHash: null }),
      400,
      'VALIDATION_FAILED',
    );
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it('rolls back the user, consents and tokens when the event cannot be written', async () => {
    const real = createDrizzleStore(db, clock);
    const broken: IdentityStore = {
      ...real,
      transaction: (fn) =>
        real.transaction((repos) =>
          fn({
            ...repos,
            events: {
              publish: async () => {
                throw new Error('outbox unavailable');
              },
            },
          }),
        ),
    };
    const svc = await build(broken);
    await expect(svc.register(input(), { ipHash: null })).rejects.toThrow('outbox unavailable');
    expect(await db.select().from(users)).toHaveLength(0);
    expect(await db.select().from(consents)).toHaveLength(0);
    expect(await db.select().from(refreshTokens)).toHaveLength(0);
  });
});

describe('login', () => {
  beforeEach(async () => {
    await auth.register(input(), { ipHash: null });
    hasher.verifyCalls.length = 0;
  });

  it('returns tokens for the right password', async () => {
    const r = await auth.login({ email: 'asha@example.com', password: PASSWORD });
    expect(AuthResult.parse(r).user.email).toBe('asha@example.com');
    expect(await verifyToken(r.accessToken)).toMatchObject({ sub: r.user.id });
  });

  it('gives the same 401 error for a wrong password and an unknown email', async () => {
    const wrong = await expectAppError(
      auth.login({ email: 'asha@example.com', password: 'not the password at all' }),
      401,
      'UNAUTHENTICATED',
    );
    const unknown = await expectAppError(
      auth.login({ email: 'nobody@example.com', password: PASSWORD }),
      401,
      'UNAUTHENTICATED',
    );
    expect(wrong.message).toBe('Invalid email or password');
    expect(unknown.message).toBe(wrong.message);
    expect(unknown.reason).toBe(wrong.reason);
  });

  it('runs exactly one hash verification for unknown emails too (dummy hash, timing)', async () => {
    await auth.login({ email: 'nobody@example.com', password: PASSWORD }).catch(() => {});
    expect(hasher.verifyCalls).toHaveLength(1);
    expect(hasher.verifyCalls[0]).toMatch(/^fake\$/);
    expect(hasher.verifyCalls[0]).not.toBe(`fake$${PASSWORD}`);
    await auth.login({ email: 'asha@example.com', password: 'wrong wrong wrong' }).catch(() => {});
    expect(hasher.verifyCalls).toHaveLength(2);
  });

  it('locks the account for 15 minutes after 5 consecutive failures', async () => {
    const bad = () => auth.login({ email: 'asha@example.com', password: 'wrong wrong wrong' });
    for (let i = 0; i < 4; i++) await expectAppError(bad(), 401, 'UNAUTHENTICATED');
    const locked = await expectAppError(bad(), 429, 'RATE_LIMITED', 'TOO_MANY_ATTEMPTS');
    expect(locked.message).not.toMatch(/\d/); // generic: no unlock time or counts

    // While locked even the right password is refused: the real hash is never checked, but a
    // dummy hash is, so the refusal costs the same as any other answer (F3, timing).
    const calls = hasher.verifyCalls.length;
    clock.advance(14 * MINUTE);
    await expectAppError(
      auth.login({ email: 'asha@example.com', password: PASSWORD }),
      429,
      'RATE_LIMITED',
      'TOO_MANY_ATTEMPTS',
    );
    expect(hasher.verifyCalls).toHaveLength(calls + 1);
    expect(hasher.verifyCalls.at(-1)).not.toBe(`fake$${PASSWORD}`);

    clock.advance(1 * MINUTE + 1);
    const ok = await auth.login({ email: 'asha@example.com', password: PASSWORD });
    expect(ok.user.email).toBe('asha@example.com');
  });

  // F1: the lock used to be checked on a row read before hashing, so requests already in flight
  // all got a verify, and a correct guess logged in while the account was "locked".
  it('40 concurrent logins: at most 5 real verifies, and the correct password after the threshold gets no tokens', async () => {
    const passwords = Array.from({ length: 40 }, (_, i) =>
      i === 39 ? PASSWORD : `wrong guess number ${i}`,
    );
    const results = await Promise.allSettled(
      passwords.map((password) => auth.login({ email: 'asha@example.com', password })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(0);
    const realHash = `fake$${PASSWORD}`;
    expect(hasher.verifyCalls.filter((h) => h === realHash).length).toBeLessThanOrEqual(5);
    expect(await db.select().from(refreshTokens)).toHaveLength(1); // the registration's only
  });

  it('resets the failure counter on success (failures must be consecutive)', async () => {
    const bad = () => auth.login({ email: 'asha@example.com', password: 'wrong wrong wrong' });
    for (let i = 0; i < 4; i++) await expectAppError(bad(), 401, 'UNAUTHENTICATED');
    await auth.login({ email: 'asha@example.com', password: PASSWORD });
    for (let i = 0; i < 4; i++) await expectAppError(bad(), 401, 'UNAUTHENTICATED');
    // 4 failures since the success: the 5th one locks.
    await expectAppError(bad(), 429, 'RATE_LIMITED', 'TOO_MANY_ATTEMPTS');
  });
});

describe('login throttling (F3)', () => {
  const EMAIL = 'asha@example.com';
  const from = (clientIp: string, password: string, email = EMAIL) =>
    auth.login({ email, password }, { clientIp });

  beforeEach(async () => {
    await auth.register(input(), { ipHash: null });
    hasher.verifyCalls.length = 0;
  });

  it('soft-locks one (email, client) pair after 5 failures in 15 minutes; other clients unaffected', async () => {
    for (let i = 0; i < 4; i++) await expectAppError(from('ip-a', 'wrong'), 401, 'UNAUTHENTICATED');
    await expectAppError(from('ip-a', 'wrong'), 429, 'RATE_LIMITED', 'TOO_MANY_ATTEMPTS');
    await expectAppError(from('ip-a', PASSWORD), 429, 'RATE_LIMITED', 'TOO_MANY_ATTEMPTS');
    expect((await from('ip-b', PASSWORD)).user.email).toBe(EMAIL);
  });

  it('throttles unknown emails exactly like known ones, with a hash verify on every path', async () => {
    const outcome = async (p: Promise<unknown>) => {
      const e = await p.then(
        () => undefined,
        (err: unknown) => err as AppError,
      );
      return e && { status: e.statusCode, code: e.code, reason: e.reason, message: e.message };
    };
    for (let i = 0; i < 7; i++) {
      const before = hasher.verifyCalls.length;
      const known = await outcome(from('ip-a', 'wrong'));
      expect(hasher.verifyCalls.length - before).toBe(1);
      const unknown = await outcome(from('ip-a', 'wrong', 'nobody@example.com'));
      expect(hasher.verifyCalls.length - before).toBe(2);
      expect(unknown).toEqual(known);
    }
  });

  it('caps guesses per email across all clients at 50 per 15 minutes (distributed guessing)', async () => {
    for (let i = 0; i < 50; i++) await from(`bot-${i}`, 'wrong').catch(() => {});
    await expectAppError(from('owner-ip', PASSWORD), 429, 'RATE_LIMITED', 'TOO_MANY_ATTEMPTS');
    clock.advance(15 * MINUTE + 1);
    expect((await from('owner-ip', PASSWORD)).user.email).toBe(EMAIL);
  });

  it('forgets failures older than the 15-minute window', async () => {
    for (let i = 0; i < 4; i++) await from('ip-a', 'wrong').catch(() => {});
    clock.advance(15 * MINUTE + 1);
    for (let i = 0; i < 4; i++) await expectAppError(from('ip-a', 'wrong'), 401, 'UNAUTHENTICATED');
  });

  it('purgeStale drops rows untouched for a day unless they hold an active lock', async () => {
    const store = createDrizzleStore(db, clock);
    for (let i = 0; i < 5; i++) await from('ip-a', 'wrong').catch(() => {}); // locks ip-a's pair
    await from('ip-b', 'wrong').catch(() => {});
    const count = async () =>
      rowsOf<{ n: number }>(
        await db.execute(sql`select count(*)::int as n from login_throttle`),
      )[0]!.n;
    expect(await count()).toBe(3); // two pairs + the email key
    const later = new Date(clock().getTime() + 10 * MINUTE);
    expect(await store.loginThrottle.purgeStale(later, clock())).toBe(2); // the locked pair stays
    expect(await count()).toBe(1);
  });

  it('stores only keyed hashes: no email or IP in the throttle table', async () => {
    await from('203.0.113.66', 'wrong').catch(() => {});
    await from('203.0.113.66', 'wrong', 'nobody@example.com').catch(() => {});
    const rows = rowsOf<Record<string, unknown>>(
      await db.execute(sql`select * from login_throttle`),
    );
    expect(rows.length).toBe(4); // (email, ip) and email keys, for each email
    const dump = JSON.stringify(rows);
    for (const s of ['asha', 'nobody', '203.0.113.66']) expect(dump).not.toContain(s);
  });
});

describe('refresh', () => {
  let first: AuthResult;
  beforeEach(async () => {
    first = await auth.register(input(), { ipHash: null });
  });

  it('rotates: old token revoked and linked to a new token in the same family', async () => {
    clock.advance(MINUTE);
    const second = await auth.refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(await verifyToken(second.accessToken)).toMatchObject({ sub: first.user.id });
    const oldRow = (await db.select().from(refreshTokens)).find(
      (r) => r.tokenHash === sha256(first.refreshToken),
    )!;
    const newRow = (await db.select().from(refreshTokens)).find(
      (r) => r.tokenHash === sha256(second.refreshToken),
    )!;
    expect(oldRow.revokedAt).not.toBeNull();
    expect(oldRow.replacedById).toBe(newRow.id);
    expect(newRow.familyId).toBe(oldRow.familyId);
    expect(newRow.revokedAt).toBeNull();
  });

  it('treats a reused (already rotated) token as theft: revokes the whole family, 401', async () => {
    const second = await auth.refresh(first.refreshToken);
    await expectAppError(auth.refresh(first.refreshToken), 401, 'UNAUTHENTICATED');
    // The legitimately rotated token is now dead too.
    await expectAppError(auth.refresh(second.refreshToken), 401, 'UNAUTHENTICATED');
    const rows = await db.select().from(refreshTokens);
    expect(rows.every((r) => r.revokedAt !== null)).toBe(true);
  });

  it('does not touch other families of the same user on reuse', async () => {
    const otherDevice = await auth.login({ email: 'asha@example.com', password: PASSWORD });
    await auth.refresh(first.refreshToken);
    await auth.refresh(first.refreshToken).catch(() => {});
    const next = await auth.refresh(otherDevice.refreshToken);
    expect(next.user.id).toBe(first.user.id);
  });

  it('lets only one of two concurrent uses of the same token succeed', async () => {
    const results = await Promise.allSettled([
      auth.refresh(first.refreshToken),
      auth.refresh(first.refreshToken),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('rejects unknown and expired tokens with 401', async () => {
    await expectAppError(auth.refresh('x'.repeat(43)), 401, 'UNAUTHENTICATED');
    clock.advance(30 * DAY + 1);
    await expectAppError(auth.refresh(first.refreshToken), 401, 'UNAUTHENTICATED');
  });

  it('puts the current name and role in the new access token', async () => {
    await db
      .update(users)
      .set({ name: 'Asha R', role: 'ADMIN' })
      .where(eq(users.id, first.user.id));
    const r = await auth.refresh(first.refreshToken);
    expect(await verifyToken(r.accessToken)).toMatchObject({ name: 'Asha R', role: 'ADMIN' });
  });
});

describe('logout', () => {
  it('revokes the refresh token and is idempotent', async () => {
    const r = await auth.register(input(), { ipHash: null });
    await auth.logout(r.refreshToken);
    await auth.logout(r.refreshToken);
    await auth.logout('y'.repeat(43));
    await expectAppError(auth.refresh(r.refreshToken), 401, 'UNAUTHENTICATED');
  });
});
