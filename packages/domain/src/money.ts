/**
 * All monetary amounts in the system are integer paise (1 rupee = 100 paise).
 * Integers avoid floating-point drift in fee and saving calculations.
 */
export type Paise = number;

export function rupees(amount: number): Paise {
  if (!Number.isFinite(amount)) throw new RangeError('amount must be a finite number');
  return Math.round(amount * 100);
}

export function toRupees(paise: Paise): number {
  return paise / 100;
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** Formats paise as Indian rupees with lakh/crore grouping, e.g. ₹12,18,000. */
export function formatINR(paise: Paise): string {
  const sign = paise < 0 ? '-' : '';
  return `${sign}₹${inr.format(Math.abs(paise) / 100)}`;
}

export function assertPaise(value: number, field: string): void {
  if (!Number.isInteger(value)) throw new RangeError(`${field} must be an integer number of paise`);
  if (value < 0) throw new RangeError(`${field} must not be negative`);
}
