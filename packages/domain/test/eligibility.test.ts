import { describe, expect, it } from 'vitest';
import { checkJoinEligibility, checkLeaveEligibility } from '../src/eligibility';

const now = new Date('2026-10-01T10:00:00Z');
const group = {
  status: 'GATHERING' as const,
  seatsTaken: 28,
  targetSize: 40,
  bookingDeadline: new Date('2026-10-15T18:30:00Z'),
};

describe('checkJoinEligibility', () => {
  it('accepts a valid join', () => {
    expect(checkJoinEligibility({ group, seats: 2, alreadyMember: false, now })).toEqual({
      ok: true,
    });
  });
  it('rejects duplicate membership', () => {
    expect(checkJoinEligibility({ group, seats: 1, alreadyMember: true, now })).toEqual({
      ok: false,
      reason: 'ALREADY_MEMBER',
    });
  });
  it('rejects when seats would exceed the group target', () => {
    expect(
      checkJoinEligibility({
        group: { ...group, seatsTaken: 35 },
        seats: 6,
        alreadyMember: false,
        now,
      }),
    ).toEqual({
      ok: false,
      reason: 'GROUP_FULL',
    });
  });
  it('rejects after the booking deadline', () => {
    const late = new Date('2026-10-16T00:00:00Z');
    expect(checkJoinEligibility({ group, seats: 1, alreadyMember: false, now: late })).toEqual({
      ok: false,
      reason: 'DEADLINE_PASSED',
    });
  });
  it('rejects when the group no longer accepts members', () => {
    const closed = { ...group, status: 'QUOTE_RECEIVED' as const };
    expect(checkJoinEligibility({ group: closed, seats: 1, alreadyMember: false, now })).toEqual({
      ok: false,
      reason: 'GROUP_CLOSED',
    });
  });
  it('rejects invalid seat counts', () => {
    expect(checkJoinEligibility({ group, seats: 0, alreadyMember: false, now }).ok).toBe(false);
    expect(checkJoinEligibility({ group, seats: 10, alreadyMember: false, now }).ok).toBe(false);
  });
});

describe('checkLeaveEligibility', () => {
  it('allows leaving before booking confirmation', () => {
    expect(checkLeaveEligibility({ status: 'PASSENGER_CONFIRMATION', isMember: true })).toEqual({
      ok: true,
    });
  });
  it('refuses after booking confirmed or for non-members', () => {
    expect(checkLeaveEligibility({ status: 'BOOKING_CONFIRMED', isMember: true })).toEqual({
      ok: false,
      reason: 'BOOKING_LOCKED',
    });
    expect(checkLeaveEligibility({ status: 'GATHERING', isMember: false })).toEqual({
      ok: false,
      reason: 'NOT_A_MEMBER',
    });
  });
  it('refuses leaving a cancelled group with GROUP_CLOSED, not BOOKING_LOCKED', () => {
    expect(checkLeaveEligibility({ status: 'CANCELLED', isMember: true })).toEqual({
      ok: false,
      reason: 'GROUP_CLOSED',
    });
  });
  it('refuses a member whose request is already BOOKED, whatever the group status', () => {
    expect(
      checkLeaveEligibility({ status: 'QUOTE_RECEIVED', isMember: true, hasBookedRequest: true }),
    ).toEqual({ ok: false, reason: 'BOOKING_LOCKED' });
  });
});
