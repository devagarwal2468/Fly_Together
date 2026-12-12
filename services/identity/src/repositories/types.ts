import type { EventType, PayloadOf } from '@ft/contracts';
import type { ConsentRow, PhoneVerificationRow, RefreshTokenRow, UserRow } from '../db/schema';

export type Role = 'USER' | 'ADMIN';

export interface NewUser {
  email: string;
  name: string;
  phone: string | null;
  passwordHash: string;
  role: Role;
  createdAt: Date;
}

export interface ProfilePatch {
  name?: string;
  phone?: string | null;
  /** Only ever set to null here (removing the number); verification goes through markPhoneVerified. */
  phoneVerifiedAt?: null;
  homeCityCode?: string | null;
}

export interface UserCursor {
  createdAt: Date;
  id: string;
}

export interface UserRepository {
  /** Inserts unless the email is taken; returns undefined on conflict (no exception). */
  insertIfEmailFree(user: NewUser): Promise<UserRow | undefined>;
  findByEmail(email: string): Promise<UserRow | undefined>;
  findById(id: string): Promise<UserRow | undefined>;
  updateProfile(id: string, patch: ProfilePatch, now: Date): Promise<UserRow | undefined>;
  /** The active account that verified this number, if any. */
  findByVerifiedPhone(phone: string): Promise<UserRow | undefined>;
  /**
   * Sets phone + phone_verified_at on an active account. Returns undefined when the number is
   * verified on another account (unique index), without aborting the caller's transaction.
   */
  markPhoneVerified(id: string, phone: string, now: Date): Promise<UserRow | undefined>;
  /** Replaces personal data with placeholders and marks the account erased. */
  anonymise(id: string, now: Date): Promise<void>;
  /** Active (not erased) users, newest first, strictly after the cursor. */
  listActive(opts: { cursor?: UserCursor; limit: number }): Promise<UserRow[]>;
  stats(since: Date): Promise<{ totalUsers: number; newUsersLast7Days: number; admins: number }>;
}

export interface NewRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface RefreshTokenRepository {
  insert(token: NewRefreshToken): Promise<void>;
  findByHash(tokenHash: string): Promise<RefreshTokenRow | undefined>;
  /** Revokes only if still active; false means someone else already used/revoked it. */
  revokeIfActive(id: string, now: Date): Promise<boolean>;
  setReplacedBy(id: string, replacedById: string): Promise<void>;
  revokeFamily(familyId: string, now: Date): Promise<number>;
  revokeAllForUser(userId: string, now: Date): Promise<number>;
  revokeByHash(tokenHash: string, now: Date): Promise<void>;
}

export interface NewConsent {
  userId: string;
  purpose: string;
  policyVersion: string;
  grantedAt: Date;
  ipHash: string | null;
}

export interface ConsentRepository {
  insert(consent: NewConsent): Promise<ConsentRow>;
  listForUser(userId: string): Promise<ConsentRow[]>;
  /**
   * Serialises consent changes of one user until the transaction ends (advisory lock), so the
   * version below is computed by one change at a time.
   */
  lockUser(userId: string): Promise<void>;
  /** The user's active (not withdrawn) consent for the purpose, if any. */
  findActive(userId: string, purpose: string): Promise<ConsentRow | undefined>;
  /**
   * Number of state changes of this consent: one per grant (row) plus one per withdrawal. It only
   * grows, so it orders the consent events (F8d).
   */
  version(userId: string, purpose: string): Promise<number>;
  /** Sets withdrawn_at on the user's active consents for the purpose; returns updated rows. */
  withdrawActive(userId: string, purpose: string, now: Date): Promise<ConsentRow[]>;
  withdrawAllForUser(userId: string, now: Date): Promise<number>;
}

export interface EventPublisher {
  publish<T extends EventType>(type: T, payload: PayloadOf<T>): Promise<void>;
}

export interface ThrottleRuleAt {
  maxAttempts: number;
  /** Failures older than this start a new window. */
  windowStart: Date;
  /** Lock expiry set when maxAttempts is exceeded. */
  lockUntil: Date;
}

/** Fixed-window failure counters keyed by an opaque hash (see login-throttle.ts). */
export interface LoginThrottleRepository {
  /**
   * Reserves one password check before it runs, in one atomic upsert, so concurrent requests
   * cannot all pass a stale check (F1). The attempt counts as a failure up front. Refused while
   * the key is locked, or when this attempt would exceed maxAttempts (which sets the lock).
   */
  reserve(key: string, now: Date, rule: ThrottleRuleAt): Promise<boolean>;
  /**
   * After a reserved check failed: locks the key once its counter reached maxAttempts.
   * Returns true when the key is now locked.
   */
  recordFailure(key: string, now: Date, rule: ThrottleRuleAt): Promise<boolean>;
  isLocked(key: string, now: Date): Promise<boolean>;
  /**
   * After a reserved check succeeded: resets the key unless a lock became active meanwhile.
   * Returns false (and changes nothing) when it is locked.
   */
  resetIfUnlocked(key: string, now: Date): Promise<boolean>;
  /** Deletes rows untouched since `before` that hold no active lock. Returns how many. */
  purgeStale(before: Date, now: Date): Promise<number>;
}

export interface NewPhoneVerification {
  userId: string;
  phone: string;
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
}

/** The pending one-time code per account (see phone-verification.ts). */
export interface PhoneVerificationRepository {
  /**
   * Stores a new code for the user, replacing the previous one, unless the previous one was sent
   * after `cooldownStart`. Atomic (one upsert), so concurrent requests cannot both send.
   * Returns false during the cooldown.
   */
  replaceIfCooledDown(row: NewPhoneVerification, cooldownStart: Date): Promise<boolean>;
  find(userId: string): Promise<PhoneVerificationRow | undefined>;
  /**
   * Counts one attempt before the comparison runs (atomic), only while the code is unexpired and
   * below maxAttempts. Returns the row after the increment, or undefined when refused.
   */
  reserveAttempt(
    userId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<PhoneVerificationRow | undefined>;
  /** Deletes the code only if it is still this one; false means it was used or replaced. */
  deleteIfCurrent(userId: string, codeHash: string): Promise<boolean>;
  deleteForUser(userId: string): Promise<void>;
  /** Deletes codes that expired before `now`. Returns how many. */
  purgeExpired(now: Date): Promise<number>;
}

/** Fixed-window daily SMS counters keyed by an opaque HMAC (see phone-verification.ts). */
export interface PhoneSendCounterRepository {
  /**
   * Counts one send under `key` unless max sends were already counted since `windowStart`; a
   * window that ended starts again at 1. Atomic (one upsert). Returns false when refused.
   */
  reserve(key: string, now: Date, rule: { max: number; windowStart: Date }): Promise<boolean>;
  /** Deletes counters whose window started at or before `windowStart`. Returns how many. */
  purgeEnded(windowStart: Date): Promise<number>;
}

export interface OutboxRepository {
  /**
   * Replaces personal data (the name) in every outbox event about the user, published or not.
   * Returns the number of events changed.
   */
  scrubUser(userId: string): Promise<number>;
}

export interface Repositories {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  consents: ConsentRepository;
  loginThrottle: LoginThrottleRepository;
  phoneVerifications: PhoneVerificationRepository;
  phoneSendCounters: PhoneSendCounterRepository;
  outbox: OutboxRepository;
  /** Writes to the transactional outbox; only meaningful inside a transaction. */
  events: EventPublisher;
}

/** Repositories plus a unit of work: everything inside `transaction` commits or rolls back together. */
export interface IdentityStore extends Repositories {
  transaction<T>(fn: (repos: Repositories) => Promise<T>): Promise<T>;
}
