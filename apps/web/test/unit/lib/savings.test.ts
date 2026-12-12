import { describe, expect, it } from 'vitest';
import { computeIllustrativeSaving, PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

describe('computeIllustrativeSaving', () => {
  it('uses a ₹199 platform fee per seat', () => {
    expect(PLATFORM_FEE_PER_SEAT_PAISE).toBe(19_900);
  });

  it('reproduces the illustrative ₹18,000 -> ₹12,000 example for one seat', () => {
    const r = computeIllustrativeSaving({
      individualRupees: '18000',
      groupRupees: '12000',
      seats: 1,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.breakdown.groupFareTotal).toBe(1_200_000);
    expect(r.breakdown.platformFeeTotal).toBe(19_900);
    expect(r.breakdown.totalPayable).toBe(1_219_900);
    expect(r.breakdown.estimatedSaving).toBe(580_100);
    expect(r.perSeatSaving).toBe(580_100);
  });

  it('scales with seats', () => {
    const r = computeIllustrativeSaving({
      individualRupees: '18000',
      groupRupees: '12000',
      seats: 3,
    });
    expect(r.ok && r.breakdown.estimatedSaving).toBe(1_740_300);
  });

  it('reports no saving when the group fare plus fee is higher', () => {
    const r = computeIllustrativeSaving({
      individualRupees: '6000',
      groupRupees: '5900',
      seats: 1,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.breakdown.isSaving).toBe(false);
    expect(r.breakdown.estimatedSaving).toBe(-9_900);
  });

  it('returns a field error instead of throwing on bad input', () => {
    const r = computeIllustrativeSaving({ individualRupees: '', groupRupees: '12000', seats: 1 });
    expect(r).toEqual({
      ok: false,
      field: 'individual',
      message: 'Enter the fare you would pay alone',
    });
    const s = computeIllustrativeSaving({
      individualRupees: '100',
      groupRupees: '12000',
      seats: 12,
    });
    expect(s.ok).toBe(false);
  });
});
