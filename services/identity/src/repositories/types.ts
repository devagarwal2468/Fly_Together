import type { EventType, PayloadOf } from '@ft/contracts';
import type { ConsentRow, RefreshTokenRow, UserRow } from '../db/schema';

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
  outbox: OutboxRepository;
  /** Writes to the transactional outbox; only meaningful inside a transaction. */
  events: EventPublisher;
}

/** Repositories plus a unit of work: everything inside `transaction` commits or rolls back together. */
export interface IdentityStore extends Repositories {
  transaction<T>(fn: (repos: Repositories) => Promise<T>): Promise<T>;
}
