import { describe, expect, it } from 'vitest';
import { canGiveAgain } from '@/lib/consents';

const row = (id: string, purpose: string, grantedAt: string, withdrawnAt: string | null) => ({
  id,
  purpose,
  grantedAt,
  withdrawnAt,
});

// F8d: a withdrawn consent can be given again from the profile; the history stays visible.
describe('canGiveAgain', () => {
  it('offers it only on the latest record of a withdrawn, non-account purpose', () => {
    const list = [
      row('a', 'account', '2026-12-01T10:00:00Z', null),
      row('d1', 'group-booking-data-sharing', '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z'),
      row('d2', 'group-booking-data-sharing', '2026-12-03T10:00:00Z', '2026-12-04T10:00:00Z'),
    ];
    const ids = canGiveAgain(list);
    expect([...ids]).toEqual(['d2']);
  });

  it('offers nothing while the purpose has an active record', () => {
    const list = [
      row('d1', 'group-booking-data-sharing', '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z'),
      row('d2', 'group-booking-data-sharing', '2026-12-03T10:00:00Z', null),
    ];
    expect(canGiveAgain(list).size).toBe(0);
  });

  it('never offers the account consent (deleting the account is the way out)', () => {
    expect(
      canGiveAgain([row('a', 'account', '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z')]).size,
    ).toBe(0);
  });
});
