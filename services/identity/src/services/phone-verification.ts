import { createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  maskIndianMobile,
  type PhoneVerificationChallengeDto,
  type PhoneVerificationConfirm,
  type PhoneVerificationRequest,
  type UserDto,
} from '@ft/contracts';
import { AppError, BusinessRuleError, ConflictError, UnauthenticatedError } from '@ft/platform';
import type { PhoneVerificationRow, UserRow } from '../db/schema';
import type { IdentityStore } from '../repositories/types';
import type { ClientContext } from './auth-service';
import type { Clock } from './clock';
import { toUserDto } from './dto';
import type { DevSmsOutbox, SmsSender } from './sms';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

/**
 * Limits for phone verification (F6). Every SMS costs money and can be abused ("SMS pumping" /
 * toll fraud: bots trigger many texts to numbers whose operator pays the attacker; or bombing a
 * victim's phone), so sends are capped in three independent ways.
 */
export interface PhoneVerificationPolicy {
  /** A code is valid for 10 minutes: enough to switch apps and type it, short enough to go stale. */
  codeTtlMs: number;
  /** 5 wrong codes and the code is gone (5 guesses in 10^6 = 0.0005% per code). */
  maxAttempts: number;
  /** 60 s between sends to one account: a person rarely needs it sooner; bots are slowed. */
  resendCooldownMs: number;
  /** Length of the fixed window the daily caps count in. */
  windowMs: number;
  /** 5 codes a day to one number, across all accounts: bounds bombing of any one phone. */
  maxSendsPerNumber: number;
  /** 5 codes a day per account: bounds number hopping (and guesses: 5 codes × 5 tries a day). */
  maxSendsPerUser: number;
  /**
   * 30 codes a day per client IP: bounds account farming from one machine. Kept well above one
   * person's need because many Indian users share an IP (mobile carrier CGNAT, campus and office
   * NAT); a real SMS provider's spend alerts are the backstop. Configurable per deployment.
   */
  maxSendsPerIp: number;
}

export const DEFAULT_PHONE_VERIFICATION_POLICY: PhoneVerificationPolicy = {
  codeTtlMs: 10 * MINUTE,
  maxAttempts: 5,
  resendCooldownMs: 60 * SECOND,
  windowMs: DAY,
  maxSendsPerNumber: 5,
  maxSendsPerUser: 5,
  maxSendsPerIp: 30,
};

export interface PhoneVerificationService {
  /** Sends a new code to the number (replacing any pending one). */
  request(
    userId: string,
    input: PhoneVerificationRequest,
    ctx?: ClientContext,
  ): Promise<PhoneVerificationChallengeDto>;
  /**
   * Sends a new code to the number of the pending (possibly expired or invalidated) code, so the
   * client never needs the full number back. Same cooldown and caps as request().
   */
  resend(userId: string, ctx?: ClientContext): Promise<PhoneVerificationChallengeDto>;
  /** The pending, unexpired code's masked number and times; null when there is none. */
  pending(userId: string): Promise<PhoneVerificationChallengeDto | null>;
  /** Checks the code; on success the number is the account's verified number. */
  confirm(userId: string, input: PhoneVerificationConfirm): Promise<UserDto>;
  /** Deletes expired codes and counters whose window ended (hourly job). */
  purgeExpired(): Promise<{ codes: number; counters: number }>;
}

export class PhoneCodeRateLimitError extends AppError {
  constructor(reason: 'RESEND_COOLDOWN' | 'TOO_MANY_CODES', message: string, details?: unknown) {
    super(429, 'RATE_LIMITED', message, reason, details);
  }
}

/** Thrown inside the send transaction to roll back every counter when one cap refuses. */
class CapReached extends Error {}

export function createPhoneVerificationService(deps: {
  store: IdentityStore;
  sms: SmsSender;
  clock: Clock;
  /** Server secret the code and counter keys are derived from (PHONE_OTP_SECRET). */
  secret?: string;
  policy?: PhoneVerificationPolicy;
  /** Public demo only (PUBLIC_DEMO=true): codes to show the person instead of sending them. */
  demoCodes?: DevSmsOutbox;
}): PhoneVerificationService {
  const { store, sms, clock } = deps;
  const policy = deps.policy ?? DEFAULT_PHONE_VERIFICATION_POLICY;
  const ikm = deps.secret ?? randomBytes(32);
  // Separate HKDF labels: a code hash and a counter key can never collide or be swapped.
  const codeKey = Buffer.from(hkdfSync('sha256', ikm, 'ft-identity', 'phone-otp-code', 32));
  const counterKey = Buffer.from(hkdfSync('sha256', ikm, 'ft-identity', 'phone-otp-counter', 32));
  const mac = (key: Buffer, ...parts: string[]) =>
    createHmac('sha256', key).update(parts.join('\u0000')).digest('hex');
  /** The code is bound to the account and number it was sent for. */
  const hashCode = (userId: string, phone: string, code: string) =>
    mac(codeKey, userId, phone, code);

  async function activeUser(userId: string): Promise<UserRow> {
    const user = await store.users.findById(userId);
    if (!user || user.erasedAt) throw new UnauthenticatedError();
    return user;
  }

  const challengeDto = (row: { phone: string; expiresAt: Date; sentAt: Date }) => ({
    maskedPhone: maskIndianMobile(row.phone),
    expiresAt: row.expiresAt.toISOString(),
    resendAvailableAt: new Date(row.sentAt.getTime() + policy.resendCooldownMs).toISOString(),
    ...demoCode(row.phone),
  });

  function demoCode(phone: string): { demoCode?: string } {
    const code = deps.demoCodes?.latest(phone)?.code;
    return code ? { demoCode: code } : {};
  }

  function phoneInUse(): ConflictError {
    // Says that some account holds the number, never which one.
    return new ConflictError(
      'PHONE_IN_USE',
      'This mobile number is already verified on another FlyTogether account. Use a different number.',
    );
  }

  /** Constant-time comparison of two hex HMACs (same length by construction). */
  function sameHash(a: string, b: string): boolean {
    const x = Buffer.from(a, 'hex');
    const y = Buffer.from(b, 'hex');
    return x.length === y.length && timingSafeEqual(x, y);
  }

  async function sendCode(
    user: UserRow,
    phone: string,
    ctx: ClientContext,
  ): Promise<PhoneVerificationChallengeDto> {
    const userId = user.id;
    if (user.phoneVerifiedAt && user.phone === phone) {
      throw new ConflictError(
        'PHONE_ALREADY_VERIFIED',
        'This number is already verified on your account.',
      );
    }
    // Checked before sending, so no SMS is ever sent to a number another account holds.
    const holder = await store.users.findByVerifiedPhone(phone);
    if (holder && holder.id !== userId) throw phoneInUse();

    const now = clock();
    // randomInt uses the CSPRNG; zero-padded so every code has 6 digits.
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const row = {
      userId,
      phone,
      codeHash: hashCode(userId, phone, code),
      expiresAt: new Date(now.getTime() + policy.codeTtlMs),
      sentAt: now,
    };
    const windowStart = new Date(now.getTime() - policy.windowMs);
    const caps: Array<[string, number]> = [
      [mac(counterKey, 'user', userId), policy.maxSendsPerUser],
      [mac(counterKey, 'number', phone), policy.maxSendsPerNumber],
    ];
    if (ctx.clientIp) caps.push([mac(counterKey, 'ip', ctx.clientIp), policy.maxSendsPerIp]);

    try {
      // One transaction: the cooldown check, the code and every counter commit together, or
      // (when any cap refuses) not at all, so a refusal never uses up another budget.
      await store.transaction(async (repos) => {
        const cooldownStart = new Date(now.getTime() - policy.resendCooldownMs);
        if (!(await repos.phoneVerifications.replaceIfCooledDown(row, cooldownStart))) {
          const current = await repos.phoneVerifications.find(userId);
          const readyAt = (current?.sentAt.getTime() ?? now.getTime()) + policy.resendCooldownMs;
          const retryAfterSeconds = Math.max(1, Math.ceil((readyAt - now.getTime()) / SECOND));
          throw new PhoneCodeRateLimitError(
            'RESEND_COOLDOWN',
            `Please wait ${retryAfterSeconds} seconds before asking for another code.`,
            { retryAfterSeconds },
          );
        }
        for (const [key, max] of caps) {
          if (!(await repos.phoneSendCounters.reserve(key, now, { max, windowStart }))) {
            throw new CapReached();
          }
        }
      });
    } catch (err) {
      if (err instanceof CapReached) {
        throw new PhoneCodeRateLimitError(
          'TOO_MANY_CODES',
          'Too many codes have been requested today. Please try again tomorrow.',
        );
      }
      throw err;
    }

    try {
      // Outside the transaction: never hold a database transaction open across a network call.
      await sms.sendVerificationCode({
        to: phone,
        code,
        expiresInMinutes: Math.round(policy.codeTtlMs / MINUTE),
      });
    } catch (err) {
      // The code never reached the person: discard it so they can retry at once. The daily
      // counters stay used, so a failing provider cannot be used to bypass them.
      await store.phoneVerifications.deleteIfCurrent(userId, row.codeHash);
      if (err instanceof AppError) throw err;
      throw new AppError(
        503,
        'UPSTREAM_UNAVAILABLE',
        'We could not send a text message right now. Please try again in a few minutes.',
        'SMS_UNAVAILABLE',
      );
    }
    return challengeDto(row);
  }

  return {
    async request(userId, { phone }, ctx = { clientIp: '' }) {
      return sendCode(await activeUser(userId), phone, ctx);
    },

    async resend(userId, ctx = { clientIp: '' }) {
      const user = await activeUser(userId);
      const current = await store.phoneVerifications.find(userId);
      if (!current) throw noPendingCode();
      return sendCode(user, current.phone, ctx);
    },

    async pending(userId) {
      await activeUser(userId);
      const row = await store.phoneVerifications.find(userId);
      if (!row || row.expiresAt <= clock() || row.attempts >= policy.maxAttempts) return null;
      return challengeDto(row);
    },

    async confirm(userId, { code }) {
      await activeUser(userId);
      const now = clock();
      // The attempt is counted before the comparison (atomic), so parallel guesses cannot exceed
      // maxAttempts (the same pattern as the login throttle, F1).
      const row = await store.phoneVerifications.reserveAttempt(userId, now, policy.maxAttempts);
      if (!row) throw await refusalFor(userId, now);

      if (!sameHash(row.codeHash, hashCode(userId, row.phone, code))) {
        const attemptsLeft = policy.maxAttempts - row.attempts;
        if (attemptsLeft <= 0) {
          // The row stays (attempts = max, so it can never match again) only so resend() knows
          // the number; a new code replaces it and the hourly purge deletes it once expired.
          throw new BusinessRuleError(
            'TOO_MANY_WRONG_CODES',
            'That code was wrong too many times. Please ask for a new code.',
          );
        }
        throw new AppError(
          422,
          'BUSINESS_RULE',
          `That code is not correct. You have ${attemptsLeft} ${attemptsLeft === 1 ? 'try' : 'tries'} left.`,
          'INCORRECT_CODE',
          { attemptsLeft },
        );
      }

      const outcome = await store.transaction(async (repos) => {
        // Single use: only the request that deletes the code may verify with it.
        if (!(await repos.phoneVerifications.deleteIfCurrent(userId, row.codeHash))) {
          return { kind: 'used' as const };
        }
        const holder = await repos.users.findByVerifiedPhone(row.phone);
        if (holder && holder.id !== userId) return { kind: 'taken' as const };
        const updated = await repos.users.markPhoneVerified(userId, row.phone, clock());
        // undefined: lost a race on the unique index (another account verified it meanwhile).
        return updated ? { kind: 'ok' as const, user: updated } : { kind: 'taken' as const };
      });
      if (outcome.kind === 'used') throw noPendingCode();
      if (outcome.kind === 'taken') throw phoneInUse();
      return toUserDto(outcome.user);
    },

    async purgeExpired() {
      const now = clock();
      const codes = await store.phoneVerifications.purgeExpired(now);
      const counters = await store.phoneSendCounters.purgeEnded(
        new Date(now.getTime() - policy.windowMs),
      );
      return { codes, counters };
    },
  };

  function noPendingCode(): BusinessRuleError {
    return new BusinessRuleError(
      'NO_PENDING_CODE',
      'There is no code waiting to be checked. Please ask for a new code.',
    );
  }

  /** Why an attempt could not be reserved. */
  async function refusalFor(userId: string, now: Date): Promise<AppError> {
    const row: PhoneVerificationRow | undefined = await store.phoneVerifications.find(userId);
    if (!row) return noPendingCode();
    if (row.attempts >= policy.maxAttempts) {
      return new BusinessRuleError(
        'TOO_MANY_WRONG_CODES',
        'That code was wrong too many times. Please ask for a new code.',
      );
    }
    if (row.expiresAt <= now) {
      return new BusinessRuleError(
        'CODE_EXPIRED',
        'That code has expired. Please ask for a new code.',
      );
    }
    return noPendingCode();
  }
}
