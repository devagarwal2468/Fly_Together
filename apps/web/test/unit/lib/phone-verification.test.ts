import { describe, expect, it } from 'vitest';
import {
  formatWait,
  secondsUntil,
  verifyPhoneHref,
} from '@/lib/phone-verification';

describe('verifyPhoneHref', () => {
  it('returns to a same-site path, keeping its fragment', () => {
    expect(verifyPhoneHref('/groups/abc#join')).toBe('/verify-phone?next=%2Fgroups%2Fabc%23join');
  });
  it.each(['https://evil.example', '//evil.example', '/\\evil', 'groups'])(
    'never redirects off-site (%s falls back to the dashboard)',
    (next) => {
      expect(verifyPhoneHref(next)).toBe('/verify-phone?next=%2Fdashboard');
    },
  );
  it('can open the number step to change a verified number', () => {
    expect(verifyPhoneHref('/dashboard/profile', { change: true })).toBe(
      '/verify-phone?next=%2Fdashboard%2Fprofile&change=1',
    );
  });
});

describe('secondsUntil', () => {
  const now = new Date('2026-12-12T10:00:00.000Z');
  it('rounds up and never goes below zero', () => {
    expect(secondsUntil('2026-12-12T10:00:41.200Z', now)).toBe(42);
    expect(secondsUntil('2026-12-12T09:59:00.000Z', now)).toBe(0);
  });
  it('is null before the clock is known (server render) and 0 for nonsense', () => {
    expect(secondsUntil('2026-12-12T10:01:00.000Z', null)).toBeNull();
    expect(secondsUntil('not a date', now)).toBe(0);
  });
});

describe('formatWait', () => {
  it.each([
    [5, '5 s'],
    [59, '59 s'],
    [60, '1:00'],
    [125, '2:05'],
  ])('%i → %s', (s, text) => {
    expect(formatWait(s)).toBe(text);
  });
});
