import { calculateFareBreakdown } from '@ft/domain';
import type { GroupRules } from '../config';

export interface FareSnapshot {
  seats: number;
  farePerSeat: number;
  individualFarePerSeat: number | null;
  groupFareTotal: number;
  platformFeeTotal: number;
  feeTax: number;
  totalPayable: number;
  individualFareTotal: number | null;
  estimatedSaving: number | null;
}

/**
 * Fare snapshot stored on a booking request. Totals come from the domain fee rules; the
 * comparison fields stay null when no individual-fare estimate exists (never invented).
 */
export function fareSnapshot(
  farePerSeat: number,
  individualFarePerSeat: number | null,
  seats: number,
  rules: GroupRules,
): FareSnapshot {
  const b = calculateFareBreakdown({
    individualFare: individualFarePerSeat ?? farePerSeat,
    groupFare: farePerSeat,
    platformFeePerSeat: rules.platformFeePerSeatPaise,
    feeTaxBasisPoints: rules.feeTaxBps,
    seats,
  });
  const known = individualFarePerSeat != null;
  return {
    seats,
    farePerSeat,
    individualFarePerSeat,
    groupFareTotal: b.groupFareTotal,
    platformFeeTotal: b.platformFeeTotal,
    feeTax: b.feeTax,
    totalPayable: b.totalPayable,
    individualFareTotal: known ? b.individualFareTotal : null,
    estimatedSaving: known ? b.estimatedSaving : null,
  };
}
