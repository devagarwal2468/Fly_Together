import { MAX_SEATS_PER_BOOKING } from './fees';
import { isOpenForJoining, isOpenForLeaving, type GroupStatus } from './group-status';

export type JoinRefusal =
  'ALREADY_MEMBER' | 'GROUP_FULL' | 'DEADLINE_PASSED' | 'GROUP_CLOSED' | 'INVALID_SEATS';
export type LeaveRefusal = 'NOT_A_MEMBER' | 'BOOKING_LOCKED' | 'GROUP_CLOSED';
export type Eligibility<R extends string> = { ok: true } | { ok: false; reason: R };

export interface JoinCheckInput {
  group: { status: GroupStatus; seatsTaken: number; targetSize: number; bookingDeadline: Date };
  seats: number;
  alreadyMember: boolean;
  now: Date;
}

export function checkJoinEligibility(i: JoinCheckInput): Eligibility<JoinRefusal> {
  if (!Number.isInteger(i.seats) || i.seats < 1 || i.seats > MAX_SEATS_PER_BOOKING) {
    return { ok: false, reason: 'INVALID_SEATS' };
  }
  if (i.alreadyMember) return { ok: false, reason: 'ALREADY_MEMBER' };
  if (!isOpenForJoining(i.group.status)) return { ok: false, reason: 'GROUP_CLOSED' };
  if (i.now.getTime() > i.group.bookingDeadline.getTime())
    return { ok: false, reason: 'DEADLINE_PASSED' };
  if (i.group.seatsTaken + i.seats > i.group.targetSize) return { ok: false, reason: 'GROUP_FULL' };
  return { ok: true };
}

export function checkLeaveEligibility(i: {
  status: GroupStatus;
  isMember: boolean;
  /** The member holds a request an operator already BOOKED with the airline. */
  hasBookedRequest?: boolean;
}): Eligibility<LeaveRefusal> {
  if (!i.isMember) return { ok: false, reason: 'NOT_A_MEMBER' };
  if (i.hasBookedRequest) return { ok: false, reason: 'BOOKING_LOCKED' };
  if (i.status === 'CANCELLED') return { ok: false, reason: 'GROUP_CLOSED' };
  if (!isOpenForLeaving(i.status)) return { ok: false, reason: 'BOOKING_LOCKED' };
  return { ok: true };
}
