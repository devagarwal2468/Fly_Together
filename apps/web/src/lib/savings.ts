import { calculateFareBreakdown, MAX_SEATS_PER_BOOKING, type FareBreakdown } from '@ft/domain';
import { parseRupeesToPaise } from './format';

/** FlyTogether service fee per seat used in illustrations (matches PLATFORM_FEE_PER_SEAT_PAISE). */
export const PLATFORM_FEE_PER_SEAT_PAISE = 19_900;

export type SavingResult =
  | { ok: true; breakdown: FareBreakdown; perSeatSaving: number }
  | { ok: false; field: 'individual' | 'group' | 'seats'; message: string };

/** Illustrative calculator: never a quote. Delegates the arithmetic to @ft/domain. */
export function computeIllustrativeSaving(input: {
  individualRupees: string;
  groupRupees: string;
  seats: number;
}): SavingResult {
  const individualFare = parseRupeesToPaise(input.individualRupees);
  if (individualFare == null || individualFare === 0)
    return { ok: false, field: 'individual', message: 'Enter the fare you would pay alone' };
  const groupFare = parseRupeesToPaise(input.groupRupees);
  if (groupFare == null || groupFare === 0)
    return { ok: false, field: 'group', message: 'Enter an expected group fare' };
  if (!Number.isInteger(input.seats) || input.seats < 1 || input.seats > MAX_SEATS_PER_BOOKING)
    return { ok: false, field: 'seats', message: `Choose 1 to ${MAX_SEATS_PER_BOOKING} seats` };
  const breakdown = calculateFareBreakdown({
    individualFare,
    groupFare,
    platformFeePerSeat: PLATFORM_FEE_PER_SEAT_PAISE,
    seats: input.seats,
  });
  return {
    ok: true,
    breakdown,
    perSeatSaving: Math.round(breakdown.estimatedSaving / input.seats),
  };
}
