import { assertPaise, type Paise } from './money';

export interface FareInput {
  /** Estimated fare one traveller would pay booking alone, per seat. */
  individualFare: Paise;
  /** Group fare per seat (estimate or admin-entered airline quote). */
  groupFare: Paise;
  /** Platform service fee per seat. */
  platformFeePerSeat: Paise;
  /** Tax on the platform fee in basis points (1800 = 18%). Default 0. */
  feeTaxBasisPoints?: number;
  seats: number;
}

export interface FareBreakdown {
  seats: number;
  individualFareTotal: Paise;
  groupFareTotal: Paise;
  platformFeeTotal: Paise;
  feeTax: Paise;
  totalPayable: Paise;
  /** individual total minus total payable; negative means the group deal costs more. */
  estimatedSaving: Paise;
  isSaving: boolean;
}

export const MAX_SEATS_PER_BOOKING = 9;

export function calculateFareBreakdown(input: FareInput): FareBreakdown {
  const { individualFare, groupFare, platformFeePerSeat, seats } = input;
  const taxBps = input.feeTaxBasisPoints ?? 0;
  assertPaise(individualFare, 'individualFare');
  assertPaise(groupFare, 'groupFare');
  assertPaise(platformFeePerSeat, 'platformFeePerSeat');
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS_PER_BOOKING) {
    throw new RangeError(`seats must be an integer between 1 and ${MAX_SEATS_PER_BOOKING}`);
  }
  if (!Number.isInteger(taxBps) || taxBps < 0 || taxBps > 10_000) {
    throw new RangeError('feeTaxBasisPoints must be an integer between 0 and 10000');
  }

  const individualFareTotal = individualFare * seats;
  const groupFareTotal = groupFare * seats;
  const platformFeeTotal = platformFeePerSeat * seats;
  const feeTax = Math.round((platformFeeTotal * taxBps) / 10_000);
  const totalPayable = groupFareTotal + platformFeeTotal + feeTax;
  const estimatedSaving = individualFareTotal - totalPayable;

  return {
    seats,
    individualFareTotal,
    groupFareTotal,
    platformFeeTotal,
    feeTax,
    totalPayable,
    estimatedSaving,
    isSaving: estimatedSaving > 0,
  };
}
