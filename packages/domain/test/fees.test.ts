import { describe, expect, it } from 'vitest';
import { calculateFareBreakdown } from '../src/fees';
import { rupees } from '../src/money';

describe('calculateFareBreakdown', () => {
  it('reproduces the illustrative example from the product brief', () => {
    const b = calculateFareBreakdown({
      individualFare: rupees(18000),
      groupFare: rupees(12000),
      platformFeePerSeat: rupees(199),
      seats: 1,
    });
    expect(b.totalPayable).toBe(rupees(12199));
    expect(b.estimatedSaving).toBe(rupees(5801));
    expect(b.isSaving).toBe(true);
  });

  it('multiplies by seats for a family booking', () => {
    const b = calculateFareBreakdown({
      individualFare: rupees(18000),
      groupFare: rupees(12000),
      platformFeePerSeat: rupees(199),
      seats: 3,
    });
    expect(b.groupFareTotal).toBe(rupees(36000));
    expect(b.platformFeeTotal).toBe(rupees(597));
    expect(b.totalPayable).toBe(rupees(36597));
    expect(b.estimatedSaving).toBe(rupees(17403));
  });

  it('applies tax on the platform fee only, rounded to the nearest paisa', () => {
    const b = calculateFareBreakdown({
      individualFare: rupees(10000),
      groupFare: rupees(9000),
      platformFeePerSeat: rupees(199),
      feeTaxBasisPoints: 1800,
      seats: 1,
    });
    expect(b.feeTax).toBe(3582); // 18% of 19900 paise
    expect(b.totalPayable).toBe(rupees(9000) + rupees(199) + 3582);
  });

  it('reports no saving honestly when the group fare is not cheaper', () => {
    const b = calculateFareBreakdown({
      individualFare: rupees(9000),
      groupFare: rupees(9000),
      platformFeePerSeat: rupees(199),
      seats: 1,
    });
    expect(b.isSaving).toBe(false);
    expect(b.estimatedSaving).toBe(-rupees(199));
  });

  it('rejects invalid inputs', () => {
    const base = { individualFare: 100, groupFare: 100, platformFeePerSeat: 0, seats: 1 };
    expect(() => calculateFareBreakdown({ ...base, seats: 0 })).toThrow(/seats/);
    expect(() => calculateFareBreakdown({ ...base, groupFare: -1 })).toThrow(/groupFare/);
    expect(() => calculateFareBreakdown({ ...base, individualFare: 1.5 })).toThrow(/integer/);
  });
});
