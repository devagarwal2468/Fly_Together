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
  /**
   * Reserves one password check before it runs, in a single conditional UPDATE, so concurrent
   * requests cannot all pass a stale lock check. The attempt is counted as failed up front; an
   * expired lock starts a new cycle. Refused when the account is locked, or when this attempt
   * would exceed maxAttempts (which also sets the lock until lockUntil).
   */
  reserveLoginAttempt(
    id: string,
    now: Date,
    opts: { maxAttempts: number; lockUntil: Date },
  ): Promise<{ allowed: boolean }>;
  /**
   * Called after a reserved check failed. Locks the account until lockUntil once the counter
   * has reached maxAttempts (the counter itself is never reset here). Returns the active lock.
   */
  recordFailedLogin(
    id: string,
    now: Date,
    opts: { maxAttempts: number; lockUntil: Date },
  ): Promise<{ lockedUntil: Date | null }>;
  /**
   * Called after a reserved check succeeded: resets the counter unless a lock became active while
   * the password was being checked. Returns false (and changes nothing) when locked.
   */
  resetFailedLoginsIfUnlocked(id: string, now: Date): Promise<boolean>;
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
  insert(consent: NewConsent): Promise<void>;
  listForUser(userId: string): Promise<ConsentRow[]>;
  /** Sets withdrawn_at on the user's active consents for the purpose; returns updated rows. */
  withdrawActive(userId: string, purpose: string, now: Date): Promise<ConsentRow[]>;
  withdrawAllForUser(userId: string, now: Date): Promise<number>;
}

export interface EventPublisher {
  publish<T extends EventType>(type: T, payload: PayloadOf<T>): Promise<void>;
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
  outbox: OutboxRepository;
  /** Writes to the transactional outbox; only meaningful inside a transaction. */
  events: EventPublisher;
}

/** Repositories plus a unit of work: everything inside `transaction` commits or rolls back together. */
export interface IdentityStore extends Repositories {
  transaction<T>(fn: (repos: Repositories) => Promise<T>): Promise<T>;
}
