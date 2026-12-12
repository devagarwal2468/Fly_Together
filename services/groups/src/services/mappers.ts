import { calculateFareBreakdown, resolveCity, type FareBreakdown } from '@ft/domain';
import type { BookingRequestDto, GroupDto, PassengerDto, QuoteDto } from '@ft/contracts';
import type { GroupRules } from '../config';
import type { GroupRow, MemberRow, QuoteRow } from '../db/schema';
import type { BookingWithGroup, Repositories } from '../repositories/types';

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

/** "BLR → DEL", used in event payloads. */
export const routeCode = (grp: Pick<GroupRow, 'originCode' | 'destinationCode'>): string =>
  `${grp.originCode} → ${grp.destinationCode}`;

/** "Bengaluru → Delhi", the default title. Parenthetical airport names are dropped. */
export function defaultTitle(originCode: string, destinationCode: string): string {
  const name = (code: string) => (resolveCity(code)?.name ?? code).replace(/\s*\(.*\)/, '').trim();
  return `${name(originCode)} → ${name(destinationCode)}`;
}

/** "Asha R." for members who opted in to sharing their name, otherwise "Traveller". */
export function coTravellerName(member: Pick<MemberRow, 'displayName' | 'shareNameWithGroup'>) {
  if (!member.shareNameWithGroup) return 'Traveller';
  const parts = member.displayName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0];
  if (!firstName) return 'Traveller';
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${firstName} ${last.charAt(0).toUpperCase()}.` : firstName;
}

/**
 * Fare breakdown for `seats`, or null unless both the individual-fare estimate and a group fare
 * are known. The group fare is the active airline quote when there is one, else the target estimate.
 */
export function fareFor(
  grp: Pick<GroupRow, 'estimatedIndividualFare' | 'targetGroupFare'>,
  quote: Pick<QuoteRow, 'farePerSeat'> | null | undefined,
  seats: number,
  rules: GroupRules,
): { fareEstimate: FareBreakdown | null; fareBasis: 'ESTIMATE' | 'QUOTE' | null } {
  const groupFare = quote?.farePerSeat ?? grp.targetGroupFare;
  const fareBasis = quote ? 'QUOTE' : grp.targetGroupFare != null ? 'ESTIMATE' : null;
  if (grp.estimatedIndividualFare == null || groupFare == null) {
    return { fareEstimate: null, fareBasis };
  }
  return {
    fareEstimate: calculateFareBreakdown({
      individualFare: grp.estimatedIndividualFare,
      groupFare,
      platformFeePerSeat: rules.platformFeePerSeatPaise,
      feeTaxBasisPoints: rules.feeTaxBps,
      seats,
    }),
    fareBasis,
  };
}

/** Loads the active quotes of many groups in one query; returns a lookup (null = no quote). */
export async function activeQuotesFor(
  r: Repositories,
  groups: readonly Pick<GroupRow, 'id'>[],
): Promise<(grp: Pick<GroupRow, 'id'>) => QuoteRow | null> {
  const quotes = await r.quotes.findActiveForGroups(groups.map((grp) => grp.id));
  const byGroup = new Map(quotes.map((qt) => [qt.groupId, qt]));
  return (grp) => byGroup.get(grp.id) ?? null;
}

export function toActiveQuote(qt: QuoteRow): NonNullable<GroupDto['activeQuote']> {
  return {
    id: qt.id,
    airline: qt.airline,
    flightDetails: qt.flightDetails,
    farePerSeat: qt.farePerSeat,
    validUntil: qt.validUntil.toISOString(),
    conditions: qt.conditions,
    baseFarePerSeat: qt.baseFarePerSeat,
    taxesAndFeesPerSeat: qt.taxesAndFeesPerSeat,
    depositPercentBps: qt.depositPercentBps,
    balanceDueAt: iso(qt.balanceDueAt),
    nameSubmissionDeadline: iso(qt.nameSubmissionDeadline),
    cancellationTerms: qt.cancellationTerms,
    flightNumber: qt.flightNumber,
    bestIndividualFareAtQuote: qt.bestIndividualFareAtQuote,
    bestIndividualFareObservedAt: iso(qt.bestIndividualFareObservedAt),
  };
}

export function toQuoteDto(qt: QuoteRow): QuoteDto {
  const { id: _id, ...terms } = toActiveQuote(qt);
  return {
    id: qt.id,
    groupId: qt.groupId,
    ...terms,
    seatsOffered: qt.seatsOffered,
    status: qt.status as QuoteDto['status'],
    createdAt: qt.createdAt.toISOString(),
  };
}

export interface GroupDtoExtras {
  /** undefined: anonymous caller (field omitted); null: authenticated non-member. */
  membership?: MemberRow | null;
  /** undefined: not loaded (field omitted). */
  activeQuote?: QuoteRow | null;
}

export function toGroupDto(
  grp: GroupRow,
  rules: GroupRules,
  extras: GroupDtoExtras = {},
): GroupDto {
  const seats = extras.membership?.seats ?? 1;
  const { fareEstimate, fareBasis } = fareFor(grp, extras.activeQuote, seats, rules);
  const dto: GroupDto = {
    id: grp.id,
    title: grp.title,
    originCode: grp.originCode,
    destinationCode: grp.destinationCode,
    travelDate: grp.travelDate,
    returnDate: grp.returnDate,
    preferredAirline: grp.preferredAirline,
    minGroupSize: grp.minGroupSize,
    targetSize: grp.targetSize,
    seatsTaken: grp.seatsTaken,
    memberCount: grp.memberCount,
    estimatedIndividualFare: grp.estimatedIndividualFare,
    individualFareBasis: grp.individualFareBasis,
    individualFareObservedAt: grp.individualFareObservedAt,
    fareEstimateHasBasis: grp.estimatedIndividualFare != null && grp.individualFareBasis != null,
    targetGroupFare: grp.targetGroupFare,
    bookingDeadline: grp.bookingDeadline.toISOString(),
    status: grp.status,
    isDemo: grp.isDemo,
    createdAt: grp.createdAt.toISOString(),
    fareEstimate,
    fareBasis,
  };
  if (extras.membership !== undefined) {
    dto.myMembership = extras.membership
      ? {
          seats: extras.membership.seats,
          status: extras.membership.status,
          quoteDecision: extras.membership.quoteDecision,
        }
      : null;
  }
  if (extras.activeQuote !== undefined) {
    dto.activeQuote = extras.activeQuote ? toActiveQuote(extras.activeQuote) : null;
  }
  return dto;
}

export function toBookingDto(row: BookingWithGroup): BookingRequestDto {
  return {
    id: row.id,
    groupId: row.groupId,
    quoteId: row.quoteId,
    userId: row.userId,
    seats: row.seats,
    status: row.status as BookingRequestDto['status'],
    paymentStatus: row.paymentStatus as BookingRequestDto['paymentStatus'],
    farePerSeat: row.farePerSeat,
    groupFareTotal: row.groupFareTotal,
    platformFeeTotal: row.platformFeeTotal,
    feeTax: row.feeTax,
    totalPayable: row.totalPayable,
    individualFareTotal: row.individualFareTotal,
    estimatedSaving: row.estimatedSaving,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    group: row.group,
  };
}

export function toPassengerDto(mem: MemberRow, passengerNames: string[] | null): PassengerDto {
  return {
    memberId: mem.id,
    userId: mem.userId,
    fullName: mem.displayName,
    contactPhone: mem.contactPhone,
    seats: mem.seats,
    status: mem.status as PassengerDto['status'],
    quoteDecision: mem.quoteDecision as PassengerDto['quoteDecision'],
    maxAcceptableFare: mem.maxAcceptableFare,
    joinedAt: mem.joinedAt.toISOString(),
    passengerNames,
  };
}
