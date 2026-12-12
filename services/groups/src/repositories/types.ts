import type { EventType, PayloadOf } from '@ft/contracts';
import type { GroupStatus } from '@ft/domain';
import type { BookingRow, GroupRow, HistoryRow, MemberRow, QuoteRow } from '../db/schema';

export type NewGroup = Omit<
  GroupRow,
  'id' | 'version' | 'updatedAt' | 'seatsTaken' | 'memberCount' | 'isDemo' | 'minReachedAt'
> & { seatsTaken: number; memberCount: number; isDemo?: boolean };

export type GroupPatch = Partial<
  Pick<
    GroupRow,
    | 'title'
    | 'minGroupSize'
    | 'targetSize'
    | 'estimatedIndividualFare'
    | 'individualFareBasis'
    | 'individualFareObservedAt'
    | 'targetGroupFare'
    | 'bookingDeadline'
    | 'isDemo'
    | 'status'
    | 'minReachedAt'
  >
>;

export interface RouteDateWindow {
  originCode: string;
  destinationCode: string;
  fromDate: string;
  toDate: string;
  now: Date;
}

export interface GroupRepository {
  insert(values: NewGroup): Promise<GroupRow>;
  findById(id: string): Promise<GroupRow | undefined>;
  /** SELECT ... FOR UPDATE: serialises admin/workflow changes on one group. */
  findByIdForUpdate(id: string): Promise<GroupRow | undefined>;
  /**
   * SELECT ... FOR UPDATE on the group that owns the booking request, without reading the
   * request's status first (lock order: group, then member, then booking).
   */
  findByBookingIdForUpdate(bookingId: string): Promise<GroupRow | undefined>;
  findByIds(ids: readonly string[]): Promise<GroupRow[]>;
  /** Joinable status, booking deadline in the future, travel date inside the window. */
  findOpenInWindow(w: RouteDateWindow): Promise<GroupRow[]>;
  featured(limit: number, now: Date): Promise<GroupRow[]>;
  /**
   * The single conditional UPDATE that guards capacity: succeeds only while the group is joinable,
   * before its deadline, and the seats fit. Returns undefined when any condition fails.
   */
  takeSeats(id: string, seats: number, now: Date): Promise<GroupRow | undefined>;
  releaseSeats(id: string, seats: number, members: number, now: Date): Promise<GroupRow>;
  update(id: string, patch: GroupPatch, now: Date): Promise<GroupRow>;
  listPage(q: {
    status?: GroupStatus;
    after?: { createdAt: string; id: string };
    limit: number;
  }): Promise<GroupRow[]>;
  /** Serialises group creation for one route/date (transaction-scoped advisory lock). */
  lockRouteForCreation(key: string): Promise<void>;
}

export type NewMember = Pick<
  MemberRow,
  | 'groupId'
  | 'userId'
  | 'displayName'
  | 'seats'
  | 'shareNameWithGroup'
  | 'contactPhone'
  | 'maxAcceptableFare'
  | 'joinedAt'
>;

export interface MemberRepository {
  insert(values: NewMember): Promise<MemberRow>;
  findActive(groupId: string, userId: string): Promise<MemberRow | undefined>;
  findById(id: string): Promise<MemberRow | undefined>;
  listActive(groupId: string): Promise<MemberRow[]>;
  listAll(groupId: string): Promise<MemberRow[]>;
  listActiveForUser(userId: string): Promise<MemberRow[]>;
  /** Anonymises every membership row of the user (name, phone, price preference). */
  anonymiseUser(userId: string): Promise<void>;
  /** ACTIVE memberships of the user in groups that are not BOOKING_CONFIRMED or CANCELLED. */
  countOpenGroupsForUser(userId: string): Promise<number>;
  /**
   * Transaction-scoped advisory lock on one user's memberships. Serialises a user's joins and
   * creations (the active-groups cap) and erasure. Always taken before any group lock.
   */
  lockUser(userId: string): Promise<void>;
  activeUserIds(groupId: string): Promise<string[]>;
  markLeft(id: string, now: Date): Promise<MemberRow | undefined>;
  /** When the user last LEFT this group (undefined if never). */
  lastLeftAt(groupId: string, userId: string): Promise<Date | undefined>;
  markDropped(ids: readonly string[], now: Date): Promise<MemberRow[]>;
  setDecision(id: string, decision: 'CONFIRM' | 'REJECT' | null, now: Date | null): Promise<void>;
  resetDecisions(groupId: string): Promise<void>;
}

export type NewQuote = Omit<QuoteRow, 'id' | 'status' | 'createdAt'> & { createdAt: Date };

export interface QuoteRepository {
  insert(values: NewQuote): Promise<QuoteRow>;
  /**
   * The group's ACTIVE quote that is still before valid_until. Never writes: an expired quote is
   * simply not returned (the hourly expireStaleQuotes job records status EXPIRED).
   */
  findActive(groupId: string): Promise<QuoteRow | undefined>;
  findActiveForGroups(groupIds: readonly string[]): Promise<QuoteRow[]>;
  /** The most recent quote of the group in any status. */
  findLatest(groupId: string): Promise<QuoteRow | undefined>;
  /** Marks the current ACTIVE quote SUPERSEDED and returns it. */
  supersedeActive(groupId: string): Promise<QuoteRow | undefined>;
}

export type BookingWrite = Omit<BookingRow, 'createdAt' | 'updatedAt'> & { now: Date };
export type BookingWithGroup = BookingRow & {
  group: Pick<GroupRow, 'title' | 'originCode' | 'destinationCode' | 'travelDate' | 'status'>;
};

export interface BookingRepository {
  findById(id: string): Promise<BookingRow | undefined>;
  findForMemberAndQuote(memberId: string, quoteId: string): Promise<BookingRow | undefined>;
  /** True when the member holds a BOOKED request (for any quote). */
  hasBookedForMember(memberId: string): Promise<boolean>;
  insert(values: BookingWrite): Promise<BookingRow>;
  /** Overwrites a response; never touches a BOOKED row (undefined then). */
  replace(values: BookingWrite): Promise<BookingRow | undefined>;
  /** Conditional status write: only applies while the row is still in `from` (undefined otherwise). */
  setStatus(
    id: string,
    from: BookingRow['status'],
    to: BookingRow['status'],
    now: Date,
  ): Promise<BookingRow | undefined>;
  /** CONFIRMED → CANCELLED for one member (all quotes). */
  cancelConfirmedForMember(memberId: string, now: Date): Promise<BookingRow[]>;
  cancelConfirmedForQuote(quoteId: string, now: Date): Promise<BookingRow[]>;
  cancelConfirmedForGroup(groupId: string, now: Date): Promise<BookingRow[]>;
  /** CONFIRMED and BOOKED requests for the quote: the passengers kept at booking confirmation. */
  listConfirmedOrBookedForQuote(quoteId: string): Promise<BookingRow[]>;
  /** CONFIRMED → BOOKED for the given ids (rows in any other status are left alone). */
  markBooked(ids: readonly string[], now: Date): Promise<void>;
  listForQuote(quoteId: string): Promise<BookingRow[]>;
  listForUser(userId: string): Promise<BookingWithGroup[]>;
  listAdmin(q: { status?: string; groupId?: string; limit: number }): Promise<BookingWithGroup[]>;
  withGroup(row: BookingRow): Promise<BookingWithGroup>;
  /** Drops passenger names from every request of the user that is not BOOKED. */
  dropUnbookedNamesForUser(userId: string): Promise<void>;
}

export interface HistoryRepository {
  insert(v: {
    groupId: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    changedBy: string | null;
    changedAt: Date;
  }): Promise<HistoryRow>;
  listForGroup(groupId: string): Promise<HistoryRow[]>;
}

export interface ErasedUserRepository {
  /** Records the erasure (idempotent). */
  add(userId: string, now: Date): Promise<void>;
  isErased(userId: string): Promise<boolean>;
}

export interface ConsentChange {
  userId: string;
  purpose: string;
  granted: boolean;
  version: number;
  now: Date;
}

/** Consent state mirrored from identity (F8d). */
export interface ConsentRepository {
  /** False only when identity reported the consent withdrawn (no record = given at registration). */
  isGranted(userId: string, purpose: string): Promise<boolean>;
  /** Stores the change if its version is newer than the stored one; true when it was applied. */
  apply(change: ConsentChange): Promise<boolean>;
}

/** Writes domain events to the transactional outbox of the current transaction. */
export interface EventPublisher {
  publish<T extends EventType>(type: T, payload: PayloadOf<T>): Promise<void>;
}

export interface Repositories {
  groups: GroupRepository;
  members: MemberRepository;
  quotes: QuoteRepository;
  bookings: BookingRepository;
  history: HistoryRepository;
  erasedUsers: ErasedUserRepository;
  consents: ConsentRepository;
  events: EventPublisher;
}

export interface StatsRepository {
  countsByStatus(includeDemo: boolean): Promise<Record<string, number>>;
  passengersGrouped(includeDemo: boolean): Promise<number>;
  popularRoutes(
    includeDemo: boolean,
    limit: number,
  ): Promise<Array<{ originCode: string; destinationCode: string; groups: number; seats: number }>>;
  /** Groups whose history or current status is in the given set. */
  countEverReached(statuses: readonly string[], includeDemo: boolean): Promise<number>;
  createdSince(since: Date, includeDemo: boolean): Promise<Date[]>;
}

export interface UnitOfWork {
  /** Repositories outside a transaction (reads). */
  readonly read: Repositories;
  readonly stats: StatsRepository;
  /** Runs fn in one database transaction; everything (including events) commits or rolls back together. */
  transaction<T>(fn: (r: Repositories) => Promise<T>): Promise<T>;
}
