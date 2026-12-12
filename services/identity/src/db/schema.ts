import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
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
    phone: varchar('phone', { length: 16 }),
    homeCityCode: varchar('home_city_code', { length: 3 }),
    passwordHash: text('password_hash').notNull(),
    role: userRole('role').notNull().default('USER'),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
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

export const schema = { users, refreshTokens, consents, outboxEvents, userRole };

export type UserRow = typeof users.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type ConsentRow = typeof consents.$inferSelect;
