import { describe, expect, it } from 'vitest';
import { perPersonFares } from '@/lib/fares';

const base = {
  estimatedIndividualFare: 785_000,
  targetGroupFare: 620_000,
  activeQuote: null,
  fareEstimate: null,
};

describe('perPersonFares', () => {
  it('compares the solo estimate with the group target plus the ₹199 fee', () => {
    const f = perPersonFares(base);
    expect(f.groupKind).toBe('estimate');
    expect(f.groupAllIn).toBe(639_900);
    expect(f.saving).toBe(145_100);
  });

  it('prefers an active airline quote over the target estimate', () => {
    const f = perPersonFares({
      ...base,
      activeQuote: { farePerSeat: 648_000, validUntil: '2026-10-15T08:30:00Z' },
    });
    expect(f.groupKind).toBe('quote');
    expect(f.groupFare).toBe(648_000);
    expect(f.groupAllIn).toBe(667_900);
  });

  it('uses the server breakdown (fee and tax) when present', () => {
    const f = perPersonFares({
      ...base,
      fareEstimate: {
        seats: 2,
        individualFareTotal: 1_570_000,
        groupFareTotal: 1_240_000,
        platformFeeTotal: 39_800,
        feeTax: 7_164,
        totalPayable: 1_286_964,
        estimatedSaving: 283_036,
        isSaving: true,
      },
    });
    expect(f.fee).toBe(19_900);
    expect(f.feeTax).toBe(3_582);
    expect(f.groupAllIn).toBe(643_482);
  });

  it('shows no saving when either number is missing', () => {
    expect(perPersonFares({ ...base, estimatedIndividualFare: null }).saving).toBeNull();
    expect(perPersonFares({ ...base, targetGroupFare: null }).saving).toBeNull();
  });

  it('never reports a negative saving as a saving', () => {
    const f = perPersonFares({ ...base, estimatedIndividualFare: 600_000 });
    expect(f.saving).toBeLessThan(0);
    expect(f.isSaving).toBe(false);
  });
});
