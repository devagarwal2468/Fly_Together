import 'server-only';
import { z } from 'zod';
import {
  AdminBookingDto,
  AdminGroupsPage as ContractAdminGroupsPage,
  AdminStatsDto,
  AdminUserListResponse,
  AdminUserStats,
  AuthResult,
  BookingListDto,
  ConsentDto,
  GroupDto,
  GroupListDto,
  GroupMembersDto,
  ListNotificationsResponse,
  NotificationDto,
  PassengerDto,
  PhoneVerificationChallengeDto,
  QuoteDto,
  UserDto,
} from '@ft/contracts';

/*
 * Response schemas for the gateway, taken from @ft/contracts so the web app parses exactly what
 * the services send. A response that does not match is treated as an upstream failure
 * (INVALID_RESPONSE) and the page shows its "service unavailable" state rather than bad data.
 */

export { AuthResult, UserDto };

/** A pending phone verification code: the masked number and its times (F6). */
export const PhoneChallenge = PhoneVerificationChallengeDto;
export type PhoneChallenge = z.infer<typeof PhoneVerificationChallengeDto>;
export type User = z.infer<typeof UserDto>;

export const Group = GroupDto;
export type Group = z.infer<typeof GroupDto>;
export type QuoteSummary = NonNullable<Group['activeQuote']>;

export const GroupList = GroupListDto;

export const GroupMembers = GroupMembersDto;
export type GroupMembers = z.infer<typeof GroupMembersDto>;

export const Quote = QuoteDto;

/** Member bookings; admin bookings add passenger names, so one type covers both lists. */
export const Booking = AdminBookingDto.extend({
  passengerNames: AdminBookingDto.shape.passengerNames.optional(),
});
export type Booking = z.infer<typeof Booking>;
export const BookingList = BookingListDto;
export const AdminBookingList = z.object({ bookings: z.array(AdminBookingDto) });

export const Notification = NotificationDto;
export type Notification = z.infer<typeof NotificationDto>;
export const NotificationList = ListNotificationsResponse;
export type NotificationList = z.infer<typeof ListNotificationsResponse>;

export const Consent = ConsentDto;
export type Consent = z.infer<typeof ConsentDto>;
export const ConsentList = z.array(ConsentDto);

/** GET /api/admin/overview (gateway): identity + groups admin stats. */
export const AdminOverview = z.object({ users: AdminUserStats, groups: AdminStatsDto });
export type AdminOverview = z.infer<typeof AdminOverview>;

export const AdminGroupsPage = ContractAdminGroupsPage;
export const AdminUsersPage = AdminUserListResponse;

export const Passenger = PassengerDto;
export type Passenger = z.infer<typeof PassengerDto>;
export const PassengerList = z
  .object({ passengers: z.array(PassengerDto) })
  .transform((v) => v.passengers);
