import { PLATFORM_FEE_PER_SEAT_PAISE } from './savings';

interface FareSource {
  estimatedIndividualFare: number | null;
  targetGroupFare: number | null;
  activeQuote?: { farePerSeat: number; validUntil: string } | null;
  fareEstimate?: {
    seats: number;
    platformFeeTotal: number;
    feeTax: number;
    [k: string]: unknown;
  } | null;
}

export interface PerPersonFares {
  /** Typical solo fare per person (estimate). */
  solo: number | null;
  /** Group fare per seat before our fee: the airline quote if one is active, else the target. */
  groupFare: number | null;
  groupKind: 'quote' | 'estimate' | null;
  fee: number;
  feeTax: number;
  /** Group fare + fee + fee tax, per person: the all-inclusive number to compare. */
  groupAllIn: number | null;
  saving: number | null;
  isSaving: boolean;
}

/**
 * Per-person comparison for cards and the join panel. All-inclusive: our fee is added to the
 * group fare before computing any saving (no drip pricing). Uses the server's fee and tax when the
 * group DTO carries a breakdown, otherwise the published ₹199 fee.
 */
export function perPersonFares(g: FareSource): PerPersonFares {
  const quote = g.activeQuote ?? null;
  const groupFare = quote ? quote.farePerSeat : g.targetGroupFare;
  const groupKind = quote ? 'quote' : g.targetGroupFare != null ? 'estimate' : null;
  const seats = g.fareEstimate?.seats && g.fareEstimate.seats > 0 ? g.fareEstimate.seats : null;
  const fee = seats
    ? Math.round(g.fareEstimate!.platformFeeTotal / seats)
    : PLATFORM_FEE_PER_SEAT_PAISE;
  const feeTax = seats ? Math.round(g.fareEstimate!.feeTax / seats) : 0;
  const groupAllIn = groupFare != null ? groupFare + fee + feeTax : null;
  const solo = g.estimatedIndividualFare;
  const saving = solo != null && groupAllIn != null ? solo - groupAllIn : null;
  return {
    solo,
    groupFare,
    groupKind,
    fee,
    feeTax,
    groupAllIn,
    saving,
    isSaving: (saving ?? 0) > 0,
  };
}
