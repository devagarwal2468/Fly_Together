import 'server-only';
import { z } from 'zod';
import {
  AuthResult,
  FareBreakdownDto,
  GroupDto as ContractGroupDto,
  UserDto,
} from '@ft/contracts';

/*
 * Response schemas for the gateway. Reuses @ft/contracts where a DTO exists; fields that the
 * backend branches are adding (itemised quotes, fare basis, notifications, consents, admin
 * analytics) are declared here leniently (optional/nullish) so a small contract drift degrades
 * gracefully instead of breaking a page. Unknown keys are stripped.
 */

export { AuthResult, UserDto };
export type User = z.infer<typeof UserDto>;

const nstr = z.string().nullish().transform((v) => v ?? null);
const nnum = z.number().nullish().transform((v) => v ?? null);

export const QuoteSummary = z.object({
  id: z.string(),
  airline: z.string(),
  flightDetails: nstr,
  farePerSeat: z.number(),
  validUntil: z.string(),
  conditions: nstr,
  baseFarePerSeat: nnum,
  taxesAndFeesPerSeat: nnum,
  depositPercentBps: nnum,
  balanceDueAt: nstr,
  nameSubmissionDeadline: nstr,
  cancellationTerms: nstr,
  flightNumber: nstr,
  seatsOffered: nnum,
  bestIndividualFareAtQuote: nnum,
  bestIndividualFareObservedAt: nstr,
});
export type QuoteSummary = z.infer<typeof QuoteSummary>;

export const Group = ContractGroupDto.extend({
  individualFareBasis: nstr,
  individualFareObservedAt: nstr,
  fareEstimateHasBasis: z.boolean().nullish(),
  fareEstimate: FareBreakdownDto.nullish(),
  fareBasis: z.enum(['ESTIMATE', 'QUOTE']).nullish(),
  myMembership: z
    .object({ seats: z.number(), status: z.string(), quoteDecision: z.string().nullish() })
    .nullish(),
  activeQuote: QuoteSummary.nullish(),
});
export type Group = z.infer<typeof Group>;

export const GroupList = z.object({ groups: z.array(Group) });

export const GroupMembers = z.object({
  count: z.number(),
  members: z
    .array(z.object({ displayName: z.string(), seats: z.number(), joinedAt: z.string() }))
    .optional(),
});
export type GroupMembers = z.infer<typeof GroupMembers>;

export const Booking = z.object({
  id: z.string(),
  groupId: z.string(),
  quoteId: z.string().nullish(),
  userId: z.string().nullish(),
  seats: z.number(),
  status: z.string(),
  paymentStatus: z.string().nullish(),
  farePerSeat: z.number().nullish(),
  groupFareTotal: z.number().nullish(),
  platformFeeTotal: z.number().nullish(),
  feeTax: z.number().nullish(),
  totalPayable: z.number().nullish(),
  individualFareTotal: z.number().nullish(),
  estimatedSaving: z.number().nullish(),
  createdAt: z.string(),
  updatedAt: z.string().nullish(),
  passengerNames: z.array(z.string()).nullish(),
  group: z
    .object({
      title: z.string(),
      originCode: z.string(),
      destinationCode: z.string(),
      travelDate: z.string(),
      status: z.string(),
    })
    .nullish(),
});
export type Booking = z.infer<typeof Booking>;
export const BookingList = z.object({ bookings: z.array(Booking) });

export const Notification = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  link: nstr,
  groupId: nstr,
  readAt: nstr,
  createdAt: z.string(),
});
export type Notification = z.infer<typeof Notification>;
export const NotificationList = z.object({
  items: z.array(Notification),
  unreadCount: z.number(),
  nextCursor: nstr,
});
export type NotificationList = z.infer<typeof NotificationList>;

export const Consent = z.object({
  id: z.string(),
  purpose: z.string(),
  policyVersion: z.string().nullish(),
  grantedAt: z.string(),
  withdrawnAt: nstr,
});
export type Consent = z.infer<typeof Consent>;
/** Accepts `{consents: [...]}`, `{items: [...]}` or a bare array. */
export const ConsentList = z
  .union([
    z.array(Consent),
    z.object({ consents: z.array(Consent) }).transform((v) => v.consents),
    z.object({ items: z.array(Consent) }).transform((v) => v.items),
  ])
  .transform((v) => v);

export const AdminOverview = z.object({
  users: z
    .object({ totalUsers: z.number(), newUsersLast7Days: z.number(), admins: z.number() })
    .nullish(),
  groups: z
    .object({
      activeGroups: z.number(),
      totalGroups: z.number(),
      passengersGrouped: z.number(),
      groupsByStatus: z.record(z.string(), z.number()),
      popularRoutes: z.array(
        z.object({
          originCode: z.string(),
          destinationCode: z.string(),
          groups: z.number(),
          seats: z.number(),
        }),
      ),
      conversion: z.object({
        created: z.number(),
        reachedMinimum: z.number(),
        quoted: z.number(),
        booked: z.number(),
      }),
      groupsCreatedPerWeek: z.array(z.object({ weekStart: z.string(), count: z.number() })),
    })
    .nullish(),
});
export type AdminOverview = z.infer<typeof AdminOverview>;

export const AdminGroupsPage = z.object({ groups: z.array(Group), nextCursor: nstr });
export const AdminUsersPage = z.object({ items: z.array(UserDto), nextCursor: nstr });

export const Passenger = z.object({
  memberId: z.string().nullish(),
  userId: z.string(),
  fullName: z.string(),
  contactPhone: nstr,
  seats: z.number(),
  status: z.string(),
  quoteDecision: nstr,
  maxAcceptableFare: nnum,
  joinedAt: z.string(),
  passengerNames: z.array(z.string()).nullish(),
});
export type Passenger = z.infer<typeof Passenger>;
export const PassengerList = z.union([
  z.array(Passenger),
  z.object({ passengers: z.array(Passenger) }).transform((v) => v.passengers),
  z.object({ items: z.array(Passenger) }).transform((v) => v.items),
]);

