import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { outboxEvents } from '@ft/platform';

export { outboxEvents };

export const userRole = pgEnum('user_role', ['USER', 'ADMIN']);

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Always stored lowercase (enforced by a check constraint), unique. */
    email: varchar('email', { length: 254 }).notNull().unique('users_email_unique'),
    name: varchar('name', { length: 80 }).notNull(),
    /** +91XXXXXXXXXX. Verified when phone_verified_at is set (then unique among accounts). */
    phone: varchar('phone', { length: 16 }),
    /** When `phone` was confirmed with a one-time code (F6). Cleared when the number changes. */
    phoneVerifiedAt: ts('phone_verified_at'),
    homeCityCode: varchar('home_city_code', { length: 3 }),
    passwordHash: text('password_hash').notNull(),
    role: userRole('role').notNull().default('USER'),
    /**
     * @deprecated Unused since login throttling moved to `login_throttle` (2026-12-12, F3).
     * Kept for backwards-compatible rollout; drop in a later release.
     */
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    /** @deprecated See failedLoginCount. */
    lockedUntil: ts('locked_until'),
    /** Set when the account was anonymised on the user's erasure request. */
    erasedAt: ts('erased_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
    // Keyset pagination for the admin user list (newest first).
    index('users_created_at_id_idx').on(t.createdAt, t.id),
    // A verified number belongs to one account (F6). Erased accounts have no phone, so they
    // never hold a number; unverified numbers may repeat (anyone can type any number).
    uniqueIndex('users_verified_phone_unique')
      .on(t.phone)
      .where(sql`${t.phoneVerifiedAt} is not null`),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** sha256 hex of the opaque token; the token itself is never stored. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique('refresh_tokens_hash_unique'),
    familyId: uuid('family_id').notNull(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    replacedById: uuid('replaced_by_id').references((): AnyPgColumn => refreshTokens.id, {
      onDelete: 'set null',
    }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('refresh_tokens_family_idx').on(t.familyId),
    index('refresh_tokens_user_idx').on(t.userId),
  ],
);

/**
 * Consent records (DPDP Act 2023). Append-only: withdrawal sets withdrawn_at, rows are never
 * deleted. A trigger in a custom migration enforces this at the database level.
 */
export const consents = pgTable(
  'consents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    purpose: text('purpose').notNull(),
    policyVersion: text('policy_version').notNull(),
    grantedAt: ts('granted_at').notNull(),
    withdrawnAt: ts('withdrawn_at'),
    /** HMAC-SHA256 of the client IP (keyed, so it cannot be reversed by enumerating IPv4). */
    ipHash: varchar('ip_hash', { length: 64 }),
  },
  (t) => [index('consents_user_idx').on(t.userId, t.grantedAt)],
);

/**
 * Failed sign-in attempts, keyed by an HMAC of the email (and of the email plus client IP), so
 * unknown emails are throttled exactly like registered ones and no email or IP is stored.
 * Fixed window: failed_count attempts since window_started_at; locked_until when exceeded.
 */
export const loginThrottle = pgTable(
  'login_throttle',
  {
    key: varchar('key', { length: 64 }).primaryKey(),
    failedCount: integer('failed_count').notNull(),
    windowStartedAt: ts('window_started_at').notNull(),
    lockedUntil: ts('locked_until'),
    updatedAt: ts('updated_at').notNull(),
  },
  (t) => [index('login_throttle_updated_at_idx').on(t.updatedAt)],
);

/**
 * The pending phone verification code of each account (F6): at most one per user; a new request
 * replaces it. The code itself is never stored, only HMAC-SHA256(server key, user, phone, code).
 * Rows are deleted on success, after too many wrong codes, on erasure, and hourly once expired.
 */
export const phoneVerifications = pgTable(
  'phone_verifications',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    phone: varchar('phone', { length: 16 }).notNull(),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    /** Wrong codes so far (reserved before each comparison). */
    attempts: integer('attempts').notNull().default(0),
    expiresAt: ts('expires_at').notNull(),
    /** When this code was sent: the resend cooldown counts from here. */
    sentAt: ts('sent_at').notNull(),
  },
  (t) => [index('phone_verifications_expires_at_idx').on(t.expiresAt)],
);

/**
 * Daily SMS budgets (F6, SMS pumping): codes sent per account, per number and per client IP in a
 * fixed 24 h window. Keyed by an HMAC of the kind and value, so no phone number or IP is stored.
 */
export const phoneSendCounters = pgTable(
  'phone_send_counters',
  {
    key: varchar('key', { length: 64 }).primaryKey(),
    sentCount: integer('sent_count').notNull(),
    windowStartedAt: ts('window_started_at').notNull(),
  },
  (t) => [index('phone_send_counters_window_idx').on(t.windowStartedAt)],
);

export const schema = {
  users,
  refreshTokens,
  consents,
  loginThrottle,
  phoneVerifications,
  phoneSendCounters,
  outboxEvents,
  userRole,
};

export type UserRow = typeof users.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type ConsentRow = typeof consents.$inferSelect;
export type PhoneVerificationRow = typeof phoneVerifications.$inferSelect;
