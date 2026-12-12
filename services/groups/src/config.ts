import { z } from 'zod';
import {
  baseConfigSchema,
  csv,
  eventKeyIssues,
  eventVerifyKeysEnv,
  loadConfig,
  resolveEventVerifyKeys,
  secret,
} from '@ft/platform';

/** Producers whose events groups consumes (user.erased, consent changes). */
export const CONSUMES_FROM = ['identity'] as const;

const int = (min: number, max: number, def: number) =>
  z.coerce.number().int().min(min).max(max).default(def);

export const groupsConfigSchema = baseConfigSchema
  .extend({
    SERVICE_NAME: z.string().min(1).default('groups'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4002),
    /** Identity service JWKS endpoint used to verify access tokens. */
    JWKS_URL: z.url(),
    /** Comma-separated /internal/events URLs that receive our domain events. */
    EVENT_SUBSCRIBERS: csv,
    /** groups' own HMAC key: signs the events groups produces (F9: never shared with identity). */
    EVENT_SIGNING_SECRET: secret(32),
    /** `identity:<identity's key>` (a second identity entry while rotating). */
    EVENT_VERIFY_KEYS: eventVerifyKeysEnv,
    PLATFORM_FEE_PER_SEAT_PAISE: int(0, 10_000_000, 19_900),
    /** Tax on the platform fee in basis points (1800 = 18%). */
    FEE_TAX_BPS: int(0, 10_000, 0),
    DEFAULT_MIN_GROUP_SIZE: int(2, 500, 10),
    DEFAULT_TARGET_SIZE: int(2, 500, 40),
    /** Booking deadline = travel date minus N days at 23:59 IST (never sooner than now + 24h). */
    BOOKING_DEADLINE_DAYS_BEFORE: int(1, 120, 21),
    /** Airlines open sales roughly 11 months ahead. */
    MAX_BOOKING_HORIZON_DAYS: int(1, 400, 330),
    MATCH_TOLERANCE_DAYS: int(0, 3, 0),
    /** Anti-squatting (F6): open groups one user may be an active member of. */
    MAX_ACTIVE_GROUPS_PER_USER: int(1, 100, 3),
    /** Anti-squatting (F6): absolute seat cap per member per group. */
    MAX_SEATS_PER_MEMBER: int(1, 9, 6),
    /** Anti-squatting (F6): share of targetSize one member may hold, bps (never below 2 seats). */
    MAX_MEMBER_SHARE_BPS: int(1, 10_000, 2500),
    /** Anti-flapping (F7): hours before a user who left a group may join that group again. */
    REJOIN_COOLDOWN_HOURS: int(0, 720, 24),
    /**
     * Anti-squatting (F6): creating or joining a group needs a verified mobile number (the `pv`
     * access-token claim). On everywhere by default, so local demos show the real flow.
     */
    REQUIRE_PHONE_VERIFICATION: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    /**
     * Consumer dedupe rows (processed_events) are deleted after this many days. Keep it longer
     * than every way an event can be redelivered: identity's DEAD_LETTER_RETENTION_DAYS and
     * OUTBOX_RETENTION_DAYS plus ~69 minutes of automatic retries (see @ft/platform outbox.ts).
     */
    PROCESSED_EVENTS_RETENTION_DAYS: int(2, 365, 35),
    /** groups' dead-lettered outbox events are kept this long as evidence, then deleted. */
    DEAD_LETTER_RETENTION_DAYS: int(1, 365, 30),
    /** Override for the migrations folder (defaults to ../drizzle next to the code). */
    MIGRATIONS_DIR: z.string().optional(),
  })
  .superRefine((c, ctx) => {
    // A security control (F6) must not be switchable off by one environment variable in
    // production; turning it off there is a code change with review.
    if (c.NODE_ENV === 'production' && !c.REQUIRE_PHONE_VERIFICATION) {
      ctx.addIssue({
        code: 'custom',
        path: ['REQUIRE_PHONE_VERIFICATION'],
        message: 'cannot be false in production (seat squatting, security review F6)',
      });
    }
    for (const issue of eventKeyIssues({
      nodeEnv: c.NODE_ENV,
      signingSecret: c.EVENT_SIGNING_SECRET,
      verifyKeys: c.EVENT_VERIFY_KEYS,
      requiredSources: CONSUMES_FROM,
    })) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
    if (c.DEFAULT_MIN_GROUP_SIZE > c.DEFAULT_TARGET_SIZE) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEFAULT_MIN_GROUP_SIZE'],
        message: 'must not exceed DEFAULT_TARGET_SIZE',
      });
    }
  });

export type GroupsConfig = z.infer<typeof groupsConfigSchema>;

export function loadGroupsConfig(
  env: Record<string, string | undefined> = process.env,
): GroupsConfig {
  return loadConfig(groupsConfigSchema, env);
}

/**
 * Keys for verifying incoming events. Outside production, a setup that only sets the old shared
 * EVENT_SIGNING_SECRET keeps working (`legacy: true`; main.ts logs a warning).
 */
export function eventVerifyKeysFor(c: GroupsConfig) {
  return resolveEventVerifyKeys({
    nodeEnv: c.NODE_ENV,
    keys: c.EVENT_VERIFY_KEYS,
    legacySecret: c.EVENT_SIGNING_SECRET,
    sources: CONSUMES_FROM,
  });
}

/** The subset of configuration the business rules need (kept small so tests can build it by hand). */
export interface GroupRules {
  platformFeePerSeatPaise: number;
  feeTaxBps: number;
  defaultMinGroupSize: number;
  defaultTargetSize: number;
  bookingDeadlineDaysBefore: number;
  maxBookingHorizonDays: number;
  matchToleranceDays: number;
  maxActiveGroupsPerUser: number;
  maxSeatsPerMember: number;
  maxMemberShareBps: number;
  rejoinCooldownHours: number;
  /** F6: create/join need the `pv` (phone verified) claim. */
  requirePhoneVerification: boolean;
}

export function rulesFromConfig(c: GroupsConfig): GroupRules {
  return {
    platformFeePerSeatPaise: c.PLATFORM_FEE_PER_SEAT_PAISE,
    feeTaxBps: c.FEE_TAX_BPS,
    defaultMinGroupSize: c.DEFAULT_MIN_GROUP_SIZE,
    defaultTargetSize: c.DEFAULT_TARGET_SIZE,
    bookingDeadlineDaysBefore: c.BOOKING_DEADLINE_DAYS_BEFORE,
    maxBookingHorizonDays: c.MAX_BOOKING_HORIZON_DAYS,
    matchToleranceDays: c.MATCH_TOLERANCE_DAYS,
    maxActiveGroupsPerUser: c.MAX_ACTIVE_GROUPS_PER_USER,
    maxSeatsPerMember: c.MAX_SEATS_PER_MEMBER,
    maxMemberShareBps: c.MAX_MEMBER_SHARE_BPS,
    rejoinCooldownHours: c.REJOIN_COOLDOWN_HOURS,
    requirePhoneVerification: c.REQUIRE_PHONE_VERIFICATION,
  };
}

export const DEFAULT_RULES: GroupRules = {
  platformFeePerSeatPaise: 19_900,
  feeTaxBps: 0,
  defaultMinGroupSize: 10,
  defaultTargetSize: 40,
  bookingDeadlineDaysBefore: 21,
  maxBookingHorizonDays: 330,
  matchToleranceDays: 0,
  maxActiveGroupsPerUser: 3,
  maxSeatsPerMember: 6,
  maxMemberShareBps: 2500,
  rejoinCooldownHours: 24,
  requirePhoneVerification: true,
};
