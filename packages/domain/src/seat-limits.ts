/**
 * Anti-squatting seat limits (security review F6). Unverified accounts must not be able to hold
 * most of a group's seats, so one member may hold at most a share of the target size, never more
 * than an absolute maximum, and never less than 2 (a couple can always travel together).
 *
 * These caps only slow abuse down. The real fix before launch is phone/OTP verification plus a
 * refundable deposit per seat.
 */
export const MIN_SEATS_PER_MEMBER_CAP = 2;

export interface SeatLimits {
  /** Absolute cap per member per group. */
  maxSeatsPerMember: number;
  /** Share of the group's target size one member may hold, basis points (2500 = 25%). */
  maxMemberShareBps: number;
}

/** The most seats one member may hold in a group of `targetSize`. */
export function seatCapForMember(i: SeatLimits & { targetSize: number }): number {
  const share = Math.floor((i.targetSize * i.maxMemberShareBps) / 10_000);
  return Math.min(i.maxSeatsPerMember, Math.max(MIN_SEATS_PER_MEMBER_CAP, share));
}
