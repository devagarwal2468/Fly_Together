import { describe, expect, it } from 'vitest';
import { MIN_SEATS_PER_MEMBER_CAP, seatCapForMember } from '../src';

const limits = { maxSeatsPerMember: 6, maxMemberShareBps: 2500 };

describe('seatCapForMember (F6 seat squatting)', () => {
  it('caps one member at 25% of the target size', () => {
    expect(seatCapForMember({ targetSize: 20, ...limits })).toBe(5);
    expect(seatCapForMember({ targetSize: 12, ...limits })).toBe(3);
  });
  it('never caps below 2 seats, so a couple can always travel together', () => {
    expect(MIN_SEATS_PER_MEMBER_CAP).toBe(2);
    expect(seatCapForMember({ targetSize: 6, ...limits })).toBe(2);
    expect(seatCapForMember({ targetSize: 2, ...limits })).toBe(2);
  });
  it('never exceeds the absolute per-member maximum', () => {
    expect(seatCapForMember({ targetSize: 40, ...limits })).toBe(6);
    expect(
      seatCapForMember({ targetSize: 500, maxSeatsPerMember: 9, maxMemberShareBps: 10_000 }),
    ).toBe(9);
  });
  it('rounds the share down', () => {
    expect(seatCapForMember({ targetSize: 15, ...limits })).toBe(3);
  });
});
