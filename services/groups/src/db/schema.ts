import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { ALL_STATUSES } from '@ft/domain';

export { outboxEvents, processedEvents } from '@ft/platform';

const inList = (values: readonly string[]) =>
  sql.raw(values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', '));

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const MEMBER_STATUSES = ['ACTIVE', 'LEFT', 'DROPPED'] as const;
export const QUOTE_DECISIONS = ['CONFIRM', 'REJECT'] as const;
export const QUOTE_STATUSES = ['ACTIVE', 'SUPERSEDED', 'EXPIRED'] as const;
export const BOOKING_STATUSES = ['CONFIRMED', 'DECLINED', 'BOOKED', 'CANCELLED'] as const;
/** NONE for declined requests; SIMULATED when a commitment was recorded (no money moves in the MVP). */
export const PAYMENT_STATUSES = ['NONE', 'SIMULATED'] as const;

export const travelGroups = pgTable(
  'travel_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: varchar('title', { length: 80 }).notNull(),
    originCode: varchar('origin_code', { length: 3 }).notNull(),
    destinationCode: varchar('destination_code', { length: 3 }).notNull(),
    travelDate: date('travel_date', { mode: 'string' }).notNull(),
    returnDate: date('return_date', { mode: 'string' }),
    preferredAirline: varchar('preferred_airline', { length: 60 }),
    minGroupSize: integer('min_group_size').notNull(),
    targetSize: integer('target_size').notNull(),
    seatsTaken: integer('seats_taken').notNull().default(0),
    memberCount: integer('member_count').notNull().default(0),
    /** Paise per seat. Estimate only (never presented as a quote). */
    estimatedIndividualFare: integer('estimated_individual_fare'),
    /** Where the individual-fare estimate came from (honest comparison basis). */
    individualFareBasis: varchar('individual_fare_basis', { length: 200 }),
    individualFareObservedAt: date('individual_fare_observed_at', { mode: 'string' }),
    /** Paise per seat. Target/estimated group fare, not an airline quote. */
    targetGroupFare: integer('target_group_fare'),
    bookingDeadline: timestamp('booking_deadline', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('GATHERING'),
    isDemo: boolean('is_demo').notNull().default(false),
    /** First time the group reached its minimum; later automatic flips are silent (F7). */
    minReachedAt: timestamp('min_reached_at', { withTimezone: true }),
    createdBy: uuid('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('travel_groups_search_idx').on(t.originCode, t.destinationCode, t.travelDate, t.status),
    index('travel_groups_created_idx').on(t.createdAt, t.id),
    check(
      'travel_groups_seats_check',
      sql`${t.seatsTaken} >= 0 AND ${t.seatsTaken} <= ${t.targetSize}`,
    ),
    check('travel_groups_member_count_check', sql`${t.memberCount} >= 0`),
    check(
      'travel_groups_sizes_check',
      sql`${t.minGroupSize} >= 2 AND ${t.minGroupSize} <= ${t.targetSize}`,
    ),
    check('travel_groups_status_check', sql`${t.status} IN (${inList(ALL_STATUSES)})`),
    check(
      'travel_groups_fares_check',
      sql`(${t.estimatedIndividualFare} IS NULL OR ${t.estimatedIndividualFare} >= 0) AND (${t.targetGroupFare} IS NULL OR ${t.targetGroupFare} >= 0)`,
    ),
    check(
      'travel_groups_return_check',
      sql`${t.returnDate} IS NULL OR ${t.returnDate} >= ${t.travelDate}`,
    ),
  ],
);

export const groupMembers = pgTable(
  'group_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => travelGroups.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    /** Name from the access token at join time (admins see it; co-travellers see first name + initial if opted in). */
    displayName: varchar('display_name', { length: 80 }).notNull(),
    seats: integer('seats').notNull(),
    shareNameWithGroup: boolean('share_name_with_group').notNull().default(false),
    contactPhone: varchar('contact_phone', { length: 16 }),
    /** The most this member said they would pay per seat (paise), when given at group creation. */
    maxAcceptableFare: integer('max_acceptable_fare'),
    status: text('status').notNull().default('ACTIVE'),
    quoteDecision: text('quote_decision'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('group_members_active_uq')
      .on(t.groupId, t.userId)
      .where(sql`status = 'ACTIVE'`),
    index('group_members_user_idx').on(t.userId, t.status),
    check('group_members_seats_check', sql`${t.seats} >= 1 AND ${t.seats} <= 9`),
    check('group_members_status_check', sql`${t.status} IN (${inList(MEMBER_STATUSES)})`),
    check(
      'group_members_decision_check',
      sql`${t.quoteDecision} IS NULL OR ${t.quoteDecision} IN (${inList(QUOTE_DECISIONS)})`,
    ),
  ],
);

export const airlineQuotes = pgTable(
  'airline_quotes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => travelGroups.id, { onDelete: 'cascade' }),
    airline: varchar('airline', { length: 60 }).notNull(),
    flightDetails: varchar('flight_details', { length: 200 }),
    /** Admin-entered airline group fare per seat, paise. */
    farePerSeat: integer('fare_per_seat').notNull(),
    seatsOffered: integer('seats_offered'),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    conditions: text('conditions'),
    // Itemised, airline-specific terms entered by an admin per quote (never defaulted).
    baseFarePerSeat: integer('base_fare_per_seat'),
    taxesAndFeesPerSeat: integer('taxes_and_fees_per_seat'),
    depositPercentBps: integer('deposit_percent_bps'),
    balanceDueAt: timestamp('balance_due_at', { withTimezone: true }),
    nameSubmissionDeadline: timestamp('name_submission_deadline', { withTimezone: true }),
    cancellationTerms: text('cancellation_terms'),
    flightNumber: varchar('flight_number', { length: 12 }),
    /** Best individual fare observed when the quote was logged, for the group-vs-solo experiment. */
    bestIndividualFareAtQuote: integer('best_individual_fare_at_quote'),
    bestIndividualFareObservedAt: timestamp('best_individual_fare_observed_at', {
      withTimezone: true,
    }),
    status: text('status').notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('airline_quotes_group_idx').on(t.groupId, t.status),
    uniqueIndex('airline_quotes_one_active_uq')
      .on(t.groupId)
      .where(sql`status = 'ACTIVE'`),
    check('airline_quotes_fare_check', sql`${t.farePerSeat} > 0`),
    check(
      'airline_quotes_deposit_check',
      sql`${t.depositPercentBps} IS NULL OR (${t.depositPercentBps} >= 0 AND ${t.depositPercentBps} <= 10000)`,
    ),
    check(
      'airline_quotes_itemised_check',
      sql`${t.baseFarePerSeat} IS NULL OR ${t.taxesAndFeesPerSeat} IS NULL OR ${t.baseFarePerSeat} + ${t.taxesAndFeesPerSeat} = ${t.farePerSeat}`,
    ),
    check('airline_quotes_status_check', sql`${t.status} IN (${inList(QUOTE_STATUSES)})`),
  ],
);

export const bookingRequests = pgTable(
  'booking_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => travelGroups.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => groupMembers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    quoteId: uuid('quote_id')
      .notNull()
      .references(() => airlineQuotes.id, { onDelete: 'cascade' }),
    seats: integer('seats').notNull(),
    // Fare snapshot at decision time, all paise.
    farePerSeat: integer('fare_per_seat').notNull(),
    individualFarePerSeat: integer('individual_fare_per_seat'),
    groupFareTotal: integer('group_fare_total').notNull(),
    platformFeeTotal: integer('platform_fee_total').notNull(),
    feeTax: integer('fee_tax').notNull(),
    totalPayable: integer('total_payable').notNull(),
    individualFareTotal: integer('individual_fare_total'),
    estimatedSaving: integer('estimated_saving'),
    status: text('status').notNull(),
    paymentStatus: text('payment_status').notNull().default('NONE'),
    paymentReference: varchar('payment_reference', { length: 80 }),
    /** Names exactly as on government ID, one per seat. Admin-only; NULL for declined requests. */
    passengerNames: jsonb('passenger_names').$type<string[]>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('booking_requests_member_quote_uq').on(t.memberId, t.quoteId),
    index('booking_requests_user_idx').on(t.userId, t.createdAt),
    index('booking_requests_group_idx').on(t.groupId, t.status),
    check('booking_requests_status_check', sql`${t.status} IN (${inList(BOOKING_STATUSES)})`),
    check(
      'booking_requests_payment_check',
      sql`${t.paymentStatus} IN (${inList(PAYMENT_STATUSES)})`,
    ),
  ],
);

export const groupStatusHistory = pgTable(
  'group_status_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => travelGroups.id, { onDelete: 'cascade' }),
    /** NULL for the creation entry. */
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    note: text('note'),
    /** NULL when the change was automatic (headcount rule) without a human actor. */
    changedBy: uuid('changed_by'),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('group_status_history_group_idx').on(t.groupId, t.changedAt)],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id').notNull(),
    key: varchar('key', { length: 255 }).notNull(),
    route: varchar('route', { length: 200 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    /** NULL while the first request is still being processed. */
    statusCode: integer('status_code'),
    responseBody: jsonb('response_body'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/**
 * Users erased in identity (fed by user.erased). Any request carrying one of these ids is
 * refused with 401, so a still-valid access token cannot write personal data again (F8c).
 * The primary key is the lookup index.
 */
export const erasedUsers = pgTable('erased_users', {
  userId: uuid('user_id').primaryKey(),
  erasedAt: timestamp('erased_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Latest known consent state per user and purpose, fed by user.consent_withdrawn /
 * user.consent_granted from identity (F8d). `version` is identity's change counter: a change is
 * applied only when its version is higher, so late or repeated events cannot undo a newer one.
 * No row means the consent given at registration still holds.
 */
export const userConsents = pgTable(
  'user_consents',
  {
    userId: uuid('user_id').notNull(),
    purpose: varchar('purpose', { length: 40 }).notNull(),
    granted: boolean('granted').notNull(),
    version: integer('version').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.purpose] })],
);

export type GroupRow = typeof travelGroups.$inferSelect;
export type MemberRow = typeof groupMembers.$inferSelect;
export type QuoteRow = typeof airlineQuotes.$inferSelect;
export type BookingRow = typeof bookingRequests.$inferSelect;
export type HistoryRow = typeof groupStatusHistory.$inferSelect;
