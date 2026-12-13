import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { AuthResult, RegisterInput } from '@ft/contracts';
import { AppError, type Database } from '@ft/platform';
import { phoneSendCounters, phoneVerifications, users } from '../../src/db/schema';
import { createDrizzleStore } from '../../src/repositories/drizzle';
import { createAccountService, type AccountService } from '../../src/services/account-service';
import { createAuthService, type AuthService } from '../../src/services/auth-service';
import {
  createPhoneVerificationService,
  DEFAULT_PHONE_VERIFICATION_POLICY,
  type PhoneVerificationPolicy,
  type PhoneVerificationService,
} from '../../src/services/phone-verification';
import type { SmsSender } from '../../src/services/sms';
import { migratedTestDb } from '../support/db';
import { DAY, fakeClock, fakeHasher, MINUTE, testIssuer, testKeys } from '../support/fakes';

let db: Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await migratedTestDb());
});
afterAll(async () => close());

const SECOND = 1000;
const NUMBER = '+919876543210';
const OTHER_NUMBER = '+918765432109';
const IP = { clientIp: '203.0.113.7' };
const PASSWORD = 'monsoon kites over the ghats';

/** Records every SMS instead of sending it; can be told to fail. */
function recordingSms() {
  const sent: Array<{ to: string; code: string; expiresInMinutes: number }> = [];
  let failing = false;
  const sms: SmsSender & {
    sent: typeof sent;
    fail(on: boolean): void;
    lastCode(): string;
  } = {
    sent,
    fail(on) {
      failing = on;
    },
    lastCode() {
      const last = sent.at(-1);
      if (!last) throw new Error('no SMS sent');
      return last.code;
    },
    async sendVerificationCode(msg) {
      if (failing) throw new Error('provider down');
      sent.push(msg);
    },
  };
  return sms;
}

const keys = testKeys();
let clock: ReturnType<typeof fakeClock>;
let sms: ReturnType<typeof recordingSms>;
let auth: AuthService;
let account: AccountService;
let phone: PhoneVerificationService;
let asha: AuthResult;
let ravi: AuthResult;

const input = (over: Partial<RegisterInput>): RegisterInput => ({
  name: 'Asha Rawat',
  email: 'asha@example.com',
  password: PASSWORD,
  acceptTerms: true,
  ...over,
});

async function build(policy: Partial<PhoneVerificationPolicy> = {}) {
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
  phone = createPhoneVerificationService({
    store,
    sms,
    clock,
    secret: 'test-phone-otp-secret-0123456789abcdef',
    policy: { ...DEFAULT_PHONE_VERIFICATION_POLICY, ...policy },
  });
}

beforeEach(async () => {
  await db.execute(
    sql`truncate users, refresh_tokens, consents, outbox_events, login_throttle, phone_verifications, phone_send_counters cascade`,
  );
  clock = fakeClock();
  sms = recordingSms();
  await build();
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

/** Sends a code to `to` for `userId` and returns it (as the SMS port received it). */
async function send(userId: string, to = NUMBER, ctx = IP): Promise<string> {
  await phone.request(userId, { phone: to }, ctx);
  return sms.lastCode();
}

const decode = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>;

describe('request a code', () => {
  it('sends a 6-digit code through the SMS port and returns only the masked number and times', async () => {
    const now = clock();
    const res = await phone.request(asha.user.id, { phone: NUMBER }, IP);
    expect(res).toEqual({
      maskedPhone: '+91 98xxxxxx10',
      expiresAt: new Date(now.getTime() + 10 * MINUTE).toISOString(),
      resendAvailableAt: new Date(now.getTime() + 60 * SECOND).toISOString(),
    });
    expect(JSON.stringify(res)).not.toContain('9876543210');
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0]).toMatchObject({ to: NUMBER, expiresInMinutes: 10 });
    expect(sms.sent[0]!.code).toMatch(/^[0-9]{6}$/);
  });

  it('stores only a keyed hash of the code, never the code itself', async () => {
    const code = await send(asha.user.id);
    const [row] = await db
      .select()
      .from(phoneVerifications)
      .where(eq(phoneVerifications.userId, asha.user.id));
    expect(row!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.codeHash).not.toContain(code);
    const dump = JSON.stringify(
      await db.execute(sql`select * from phone_verifications, phone_send_counters`),
    );
    expect(dump).not.toContain(`"${code}"`);
    // The counters hold no phone number or IP either: only HMAC keys.
    const counters = JSON.stringify(await db.select().from(phoneSendCounters));
    expect(counters).not.toContain('9876543210');
    expect(counters).not.toContain('203.0.113.7');
  });

  it('codes vary (CSPRNG) and keep leading zeros', async () => {
    const codes = new Set<string>();
    for (let i = 0; i < 4; i++) {
      codes.add(await send(asha.user.id));
      clock.advance(61 * SECOND);
    }
    expect(codes.size).toBeGreaterThan(1);
    for (const c of codes) expect(c).toMatch(/^[0-9]{6}$/);
  });

  it('refuses a resend within 60 s (429 RESEND_COOLDOWN) and allows it after', async () => {
    await send(asha.user.id);
    clock.advance(30 * SECOND);
    const e = await appError(phone.request(asha.user.id, { phone: NUMBER }, IP));
    expect(e).toMatchObject({ statusCode: 429, code: 'RATE_LIMITED', reason: 'RESEND_COOLDOWN' });
    expect(e.details).toEqual({ retryAfterSeconds: 30 });
    expect(sms.sent).toHaveLength(1);
    clock.advance(30 * SECOND);
    await send(asha.user.id);
    expect(sms.sent).toHaveLength(2);
  });

  it('a new code replaces the previous one', async () => {
    const first = await send(asha.user.id);
    clock.advance(61 * SECOND);
    let second = await send(asha.user.id);
    while (second === first) {
      clock.advance(61 * SECOND);
      second = await send(asha.user.id);
    }
    const e = await appError(phone.confirm(asha.user.id, { code: first }));
    expect(e.reason).toBe('INCORRECT_CODE');
    await phone.confirm(asha.user.id, { code: second });
  });

  it('caps one account at 5 codes per day (number hopping), then allows more after 24 h', async () => {
    for (let i = 0; i < 5; i++) {
      await send(asha.user.id, `+9198765432${String(i).padStart(2, '0')}`);
      clock.advance(61 * SECOND);
    }
    const e = await appError(phone.request(asha.user.id, { phone: '+919876543299' }, IP));
    expect(e).toMatchObject({ statusCode: 429, reason: 'TOO_MANY_CODES' });
    expect(sms.sent).toHaveLength(5);
    clock.advance(DAY);
    await send(asha.user.id, '+919876543299');
    expect(sms.sent).toHaveLength(6);
  });

  it('caps one number at 5 codes per day across accounts (SMS bombing a victim)', async () => {
    const users3 = [
      asha,
      ravi,
      await auth.register(input({ email: 'c@example.com' }), { ipHash: null }),
    ];
    let sent = 0;
    for (const u of users3) {
      for (let i = 0; i < 2 && sent < 5; i++, sent++) {
        await send(u.user.id, NUMBER, { clientIp: `198.51.100.${sent}` });
        clock.advance(61 * SECOND);
      }
    }
    const e = await appError(
      phone.request(users3[2]!.user.id, { phone: NUMBER }, { clientIp: '198.51.100.99' }),
    );
    expect(e).toMatchObject({ statusCode: 429, reason: 'TOO_MANY_CODES' });
    expect(sms.sent).toHaveLength(5);
  });

  it('caps one client IP per day (account farming); a refusal consumes no other budget', async () => {
    await build({ maxSendsPerIp: 1 });
    await send(asha.user.id, NUMBER, IP);
    const e = await appError(phone.request(ravi.user.id, { phone: OTHER_NUMBER }, IP));
    expect(e).toMatchObject({ statusCode: 429, reason: 'TOO_MANY_CODES' });
    // Ravi's own daily budget (5) and the number's were untouched by the refused attempt.
    for (let i = 0; i < 5; i++) {
      await send(ravi.user.id, OTHER_NUMBER, { clientIp: `192.0.2.${i}` });
      clock.advance(61 * SECOND);
    }
    expect(sms.sent).toHaveLength(6);
  });

  it('409 PHONE_IN_USE for a number verified on another active account, without naming it; no SMS', async () => {
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    const e = await appError(phone.request(ravi.user.id, { phone: NUMBER }, IP));
    expect(e).toMatchObject({ statusCode: 409, reason: 'PHONE_IN_USE' });
    expect(e.message).not.toContain(asha.user.id);
    expect(e.message).not.toContain('asha');
    expect(e.message).not.toContain('Asha');
    expect(e.details).toBeUndefined();
    expect(sms.sent).toHaveLength(1);
  });

  it('409 PHONE_ALREADY_VERIFIED when the caller already verified this number; no SMS', async () => {
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    clock.advance(61 * SECOND);
    const e = await appError(phone.request(asha.user.id, { phone: NUMBER }, IP));
    expect(e).toMatchObject({ statusCode: 409, reason: 'PHONE_ALREADY_VERIFIED' });
    expect(sms.sent).toHaveLength(1);
  });

  it('503 SMS_UNAVAILABLE when the SMS port fails; the unsent code is discarded and can be retried at once', async () => {
    sms.fail(true);
    const e = await appError(phone.request(asha.user.id, { phone: NUMBER }, IP));
    expect(e).toMatchObject({ statusCode: 503, reason: 'SMS_UNAVAILABLE' });
    expect(await phone.pending(asha.user.id)).toBeNull();
    sms.fail(false);
    await send(asha.user.id);
    expect(sms.sent).toHaveLength(1);
  });

  it('401 for an erased account', async () => {
    await account.erase(asha.user.id, PASSWORD);
    const e = await appError(phone.request(asha.user.id, { phone: NUMBER }, IP));
    expect(e.statusCode).toBe(401);
  });
});

describe('resend to the pending number', () => {
  it('sends a new code to the same number without the client knowing the full number', async () => {
    const first = await send(asha.user.id);
    clock.advance(61 * SECOND);
    const res = await phone.resend(asha.user.id, IP);
    expect(res.maskedPhone).toBe('+91 98xxxxxx10');
    expect(sms.sent).toHaveLength(2);
    expect(sms.sent[1]!.to).toBe(NUMBER);
    const second = sms.lastCode();
    if (second !== first) {
      expect((await appError(phone.confirm(asha.user.id, { code: first }))).reason).toBe(
        'INCORRECT_CODE',
      );
    }
    await phone.confirm(asha.user.id, { code: second });
  });

  it('obeys the cooldown and the daily caps like a new request', async () => {
    await send(asha.user.id);
    const e = await appError(phone.resend(asha.user.id, IP));
    expect(e.reason).toBe('RESEND_COOLDOWN');
    for (let i = 0; i < 4; i++) {
      clock.advance(61 * SECOND);
      await phone.resend(asha.user.id, IP);
    }
    clock.advance(61 * SECOND);
    expect((await appError(phone.resend(asha.user.id, IP))).reason).toBe('TOO_MANY_CODES');
    expect(sms.sent).toHaveLength(5);
  });

  it('works after the code expired or was invalidated by wrong guesses', async () => {
    const code = await send(asha.user.id);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await appError(phone.confirm(asha.user.id, { code: wrong }));
    clock.advance(10 * MINUTE + 1);
    await phone.resend(asha.user.id, IP);
    await phone.confirm(asha.user.id, { code: sms.lastCode() });
  });

  it('422 NO_PENDING_CODE when no number was entered yet', async () => {
    const e = await appError(phone.resend(asha.user.id, IP));
    expect(e).toMatchObject({ statusCode: 422, reason: 'NO_PENDING_CODE' });
    expect(sms.sent).toHaveLength(0);
  });
});

describe('pending challenge', () => {
  it('returns the masked number and times, or null', async () => {
    expect(await phone.pending(asha.user.id)).toBeNull();
    const sent = await phone.request(asha.user.id, { phone: NUMBER }, IP);
    expect(await phone.pending(asha.user.id)).toEqual(sent);
    clock.advance(10 * MINUTE + 1);
    expect(await phone.pending(asha.user.id)).toBeNull();
  });
});

describe('public demo (PUBLIC_DEMO=true)', () => {
  it('returns the code in the challenge only when demo codes are wired in', async () => {
    const sent = await phone.request(asha.user.id, { phone: NUMBER }, IP);
    expect(sent).not.toHaveProperty('demoCode');

    const store = createDrizzleStore(db, clock);
    const latest = new Map<string, string>();
    const demo = createPhoneVerificationService({
      store,
      sms: {
        async sendVerificationCode(msg) {
          latest.set(msg.to, msg.code);
        },
      },
      clock,
      secret: 'test-phone-otp-secret-0123456789abcdef',
      demoCodes: {
        latest: (to) => {
          const code = latest.get(to);
          return code ? { code, sentAt: clock().toISOString() } : undefined;
        },
      },
    });
    const shown = await demo.request(ravi.user.id, { phone: OTHER_NUMBER }, IP);
    expect(shown.demoCode).toMatch(/^\d{6}$/);
    expect((await demo.pending(ravi.user.id))?.demoCode).toBe(shown.demoCode);
    // the shown code is the real one: it verifies the number
    const ok = await demo.confirm(ravi.user.id, { code: shown.demoCode! });
    expect(ok).toBeTruthy();
  });
});

describe('confirm the code', () => {
  it('verifies the number: phone and phoneVerifiedAt are set, the code is single-use', async () => {
    const code = await send(asha.user.id);
    clock.advance(MINUTE);
    const user = await phone.confirm(asha.user.id, { code });
    expect(user).toMatchObject({
      id: asha.user.id,
      phone: NUMBER,
      phoneVerifiedAt: clock().toISOString(),
    });
    expect(await phone.pending(asha.user.id)).toBeNull();
    const again = await appError(phone.confirm(asha.user.id, { code }));
    expect(again).toMatchObject({ statusCode: 422, reason: 'NO_PENDING_CODE' });
  });

  it('a wrong code says how many tries are left; the 5th wrong code invalidates the code', async () => {
    const code = await send(asha.user.id);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let left = 4; left >= 1; left--) {
      const e = await appError(phone.confirm(asha.user.id, { code: wrong }));
      expect(e).toMatchObject({ statusCode: 422, reason: 'INCORRECT_CODE' });
      expect(e.details).toEqual({ attemptsLeft: left });
    }
    const fifth = await appError(phone.confirm(asha.user.id, { code: wrong }));
    expect(fifth).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_WRONG_CODES' });
    // Even the right code no longer works: the user must request a new one.
    const after = await appError(phone.confirm(asha.user.id, { code }));
    expect(after.reason).toBe('TOO_MANY_WRONG_CODES');
    expect(await phone.pending(asha.user.id)).toBeNull();
    const [row] = await db.select().from(users).where(eq(users.id, asha.user.id));
    expect(row!.phoneVerifiedAt).toBeNull();
  });

  it('parallel wrong guesses cannot exceed the attempt limit', async () => {
    const code = await send(asha.user.id);
    const wrong = code === '000000' ? '111111' : '000000';
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => phone.confirm(asha.user.id, { code: wrong })),
    );
    const reasons = results.map((r) =>
      r.status === 'rejected' ? (r.reason as AppError).reason : 'ok',
    );
    // At most 5 comparisons ever run: 4 "incorrect", then the code is gone for everyone else.
    expect(reasons.filter((r) => r === 'INCORRECT_CODE')).toHaveLength(4);
    expect(reasons).toContain('TOO_MANY_WRONG_CODES');
    expect(
      reasons.filter((r) => r === 'TOO_MANY_WRONG_CODES' || r === 'NO_PENDING_CODE'),
    ).toHaveLength(8);
    expect(await phone.pending(asha.user.id)).toBeNull();
  });

  it('422 CODE_EXPIRED after 10 minutes, even for the right code', async () => {
    const code = await send(asha.user.id);
    clock.advance(10 * MINUTE + 1);
    const e = await appError(phone.confirm(asha.user.id, { code }));
    expect(e).toMatchObject({ statusCode: 422, reason: 'CODE_EXPIRED' });
  });

  it('422 NO_PENDING_CODE without a request', async () => {
    const e = await appError(phone.confirm(asha.user.id, { code: '123456' }));
    expect(e).toMatchObject({ statusCode: 422, reason: 'NO_PENDING_CODE' });
  });

  it('a code is bound to the account it was sent for', async () => {
    const code = await send(asha.user.id);
    const e = await appError(phone.confirm(ravi.user.id, { code }));
    expect(e.reason).toBe('NO_PENDING_CODE');
  });

  it('409 PHONE_IN_USE when another account verified the number after the code was sent', async () => {
    const raviCode = await send(ravi.user.id, NUMBER, { clientIp: '192.0.2.1' });
    clock.advance(61 * SECOND);
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    const e = await appError(phone.confirm(ravi.user.id, { code: raviCode }));
    expect(e).toMatchObject({ statusCode: 409, reason: 'PHONE_IN_USE' });
    const [row] = await db.select().from(users).where(eq(users.id, ravi.user.id));
    expect(row!.phoneVerifiedAt).toBeNull();
  });

  it('verifying a new number replaces the old verified number', async () => {
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    clock.advance(61 * SECOND);
    const user = await phone.confirm(asha.user.id, {
      code: await send(asha.user.id, OTHER_NUMBER),
    });
    expect(user.phone).toBe(OTHER_NUMBER);
    expect(user.phoneVerifiedAt).not.toBeNull();
    // The old number is free for someone else now.
    clock.advance(61 * SECOND);
    await phone.confirm(ravi.user.id, { code: await send(ravi.user.id, NUMBER) });
  });
});

describe('access token claim and profile', () => {
  it('pv is false until verified; refresh and login then issue pv: true', async () => {
    expect(decode(asha.accessToken).pv).toBe(false);
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    const refreshed = await auth.refresh(asha.refreshToken);
    expect(decode(refreshed.accessToken).pv).toBe(true);
    expect(refreshed.user.phoneVerifiedAt).not.toBeNull();
    const loggedIn = await auth.login({ email: 'asha@example.com', password: PASSWORD });
    expect(decode(loggedIn.accessToken).pv).toBe(true);
  });

  it('PATCH /me cannot swap a verified number for an unverified one', async () => {
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    const e = await appError(account.updateProfile(asha.user.id, { phone: OTHER_NUMBER }));
    expect(e).toMatchObject({ statusCode: 409, reason: 'PHONE_VERIFIED' });
    // Same number, or other fields: fine.
    const u = await account.updateProfile(asha.user.id, { phone: NUMBER, name: 'Asha R' });
    expect(u).toMatchObject({ phone: NUMBER, name: 'Asha R' });
    expect(u.phoneVerifiedAt).not.toBeNull();
  });

  it('removing the number (phone: null) also removes the verification', async () => {
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    const u = await account.updateProfile(asha.user.id, { phone: null });
    expect(u).toMatchObject({ phone: null, phoneVerifiedAt: null });
  });
});

describe('erasure', () => {
  it('clears phone_verified_at and the pending code; the number is free again', async () => {
    await phone.confirm(asha.user.id, { code: await send(asha.user.id) });
    clock.advance(61 * SECOND);
    await send(asha.user.id, OTHER_NUMBER);
    await account.erase(asha.user.id, PASSWORD);
    const [row] = await db.select().from(users).where(eq(users.id, asha.user.id));
    expect(row).toMatchObject({ phone: null, phoneVerifiedAt: null });
    const pending = await db
      .select()
      .from(phoneVerifications)
      .where(eq(phoneVerifications.userId, asha.user.id));
    expect(pending).toEqual([]);
    clock.advance(61 * SECOND);
    await phone.confirm(ravi.user.id, { code: await send(ravi.user.id, NUMBER) });
  });
});

describe('maintenance', () => {
  it('purges expired codes and finished counter windows', async () => {
    await send(asha.user.id);
    expect(await db.select().from(phoneSendCounters)).toHaveLength(3);
    clock.advance(DAY + MINUTE);
    const purged = await phone.purgeExpired();
    expect(purged).toEqual({ codes: 1, counters: 3 });
    expect(await db.select().from(phoneVerifications)).toEqual([]);
    expect(await db.select().from(phoneSendCounters)).toEqual([]);
  });
});
