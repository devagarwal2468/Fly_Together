import { describe, expect, it } from 'vitest';
import { rupees, toRupees, formatINR } from '../src/money';

describe('money (amounts are integer paise)', () => {
  it('converts rupees to paise without float drift', () => {
    expect(rupees(18000)).toBe(1_800_000);
    expect(rupees(199.99)).toBe(19_999);
  });
  it('converts paise back to rupees', () => {
    expect(toRupees(1_219_900)).toBe(12199);
  });
  it('formats with Indian digit grouping', () => {
    expect(formatINR(rupees(1218000))).toBe('₹12,18,000');
    expect(formatINR(rupees(12199))).toBe('₹12,199');
  });
  it('rejects non-finite input', () => {
    expect(() => rupees(Number.NaN)).toThrow();
  });
});
