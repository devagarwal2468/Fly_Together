import { describe, expect, it } from 'vitest';
import {
  type GroupStatus,
  canTransition,
  assertTransition,
  statusAfterHeadcountChange,
  isOpenForJoining,
  isOpenForLeaving,
  STATUS_ORDER,
} from '../src/group-status';

describe('group status workflow', () => {
  it('lists the six workflow stages in order', () => {
    expect(STATUS_ORDER).toEqual([
      'GATHERING',
      'MIN_REACHED',
      'REQUESTING_QUOTES',
      'QUOTE_RECEIVED',
      'PASSENGER_CONFIRMATION',
      'BOOKING_CONFIRMED',
    ]);
  });

  it('allows the forward happy path', () => {
    for (let i = 0; i < STATUS_ORDER.length - 1; i++) {
      expect(canTransition(STATUS_ORDER[i]!, STATUS_ORDER[i + 1]!)).toBe(true);
    }
  });

  it('forbids skipping stages and moving backwards from booked', () => {
    expect(canTransition('GATHERING', 'QUOTE_RECEIVED')).toBe(false);
    expect(canTransition('BOOKING_CONFIRMED', 'GATHERING')).toBe(false);
    expect(() => assertTransition('GATHERING', 'BOOKING_CONFIRMED')).toThrow(/GATHERING/);
  });

  it('lets admin re-request quotes when a quote is rejected', () => {
    expect(canTransition('QUOTE_RECEIVED', 'REQUESTING_QUOTES')).toBe(true);
    expect(canTransition('PASSENGER_CONFIRMATION', 'REQUESTING_QUOTES')).toBe(true);
  });

  it('allows cancelling any non-final group, never a cancelled or booked one', () => {
    expect(canTransition('GATHERING', 'CANCELLED')).toBe(true);
    expect(canTransition('PASSENGER_CONFIRMATION', 'CANCELLED')).toBe(true);
    expect(canTransition('BOOKING_CONFIRMED', 'CANCELLED')).toBe(false);
    expect(canTransition('CANCELLED', 'GATHERING')).toBe(false);
  });

  it('moves to MIN_REACHED automatically when seats reach the minimum', () => {
    expect(statusAfterHeadcountChange('GATHERING', 10, 10)).toBe('MIN_REACHED');
    expect(statusAfterHeadcountChange('GATHERING', 9, 10)).toBe('GATHERING');
  });

  it('falls back to GATHERING if members leave before quotes are requested', () => {
    expect(statusAfterHeadcountChange('MIN_REACHED', 9, 10)).toBe('GATHERING');
  });

  it('never changes later stages automatically', () => {
    const later: GroupStatus[] = ['REQUESTING_QUOTES', 'QUOTE_RECEIVED', 'BOOKING_CONFIRMED'];
    for (const s of later) expect(statusAfterHeadcountChange(s, 1, 10)).toBe(s);
  });

  it('opens joining only until quotes are requested', () => {
    expect(isOpenForJoining('GATHERING')).toBe(true);
    expect(isOpenForJoining('MIN_REACHED')).toBe(true);
    expect(isOpenForJoining('REQUESTING_QUOTES')).toBe(true);
    expect(isOpenForJoining('QUOTE_RECEIVED')).toBe(false);
    expect(isOpenForJoining('CANCELLED')).toBe(false);
  });

  it('allows leaving until the booking is confirmed', () => {
    expect(isOpenForLeaving('PASSENGER_CONFIRMATION')).toBe(true);
    expect(isOpenForLeaving('BOOKING_CONFIRMED')).toBe(false);
    expect(isOpenForLeaving('CANCELLED')).toBe(false);
  });
});
