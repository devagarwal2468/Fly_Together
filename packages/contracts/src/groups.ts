import { z } from 'zod';
import {
  CityCode,
  IndianMobile,
  IsoDate,
  IsoDateTime,
  Paise,
  Seats,
  Status,
  Uuid,
} from './primitives';

export const CreateGroupInput = z
  .object({
    title: z.string().trim().min(3).max(80).optional(),
    originCode: CityCode,
    destinationCode: CityCode,
    travelDate: IsoDate,
    returnDate: IsoDate.nullable()
      .optional()
      .transform((v) => v ?? null),
    seats: Seats,
    preferredAirline: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    /** Most the creator is willing to pay per seat, paise. */
    maxAcceptableFare: Paise.refine((v) => v > 0, 'Must be greater than zero'),
    /** Optional fare the creator has seen when booking alone, per seat, paise. */
    referenceIndividualFare: Paise.nullable()
      .optional()
      .transform((v) => v ?? null),
    contactPhone: IndianMobile,
    shareNameWithGroup: z.boolean().default(false),
  })
  .refine((v) => v.originCode !== v.destinationCode, {
    message: 'Origin and destination must differ',
    path: ['destinationCode'],
  })
  .refine((v) => v.returnDate == null || v.returnDate >= v.travelDate, {
    message: 'Return date must be on or after the travel date',
    path: ['returnDate'],
  });
export type CreateGroupInput = z.infer<typeof CreateGroupInput>;

export const SearchGroupsQuery = z.object({
  from: CityCode,
  to: CityCode,
  date: IsoDate,
  returnDate: IsoDate.optional(),
  seats: Seats.optional(),
  /** Omitted → the server's MATCH_TOLERANCE_DAYS; sent → honoured (0–3, larger values are rejected). */
  toleranceDays: z.coerce.number().int().min(0).max(3).optional(),
});
export type SearchGroupsQuery = z.infer<typeof SearchGroupsQuery>;

export const ListGroupsQuery = z.object({
  status: Status.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const JoinGroupInput = z.object({
  seats: Seats,
  shareNameWithGroup: z.boolean().default(false),
  contactPhone: IndianMobile.optional(),
});
export type JoinGroupInput = z.infer<typeof JoinGroupInput>;

export const UpdateStatusInput = z.object({
  status: Status,
  note: z.string().trim().max(500).optional(),
});
export type UpdateStatusInput = z.infer<typeof UpdateStatusInput>;

export const UpdateGroupInput = z
  .object({
    title: z.string().trim().min(3).max(80).optional(),
    minGroupSize: z.number().int().min(2).max(500).optional(),
    targetSize: z.number().int().min(2).max(500).optional(),
    estimatedIndividualFare: Paise.nullable().optional(),
    targetGroupFare: Paise.nullable().optional(),
    bookingDeadline: IsoDateTime.optional(),
    /** Marks seeded/demo data so it is never presented as real demand. */
    isDemo: z.boolean().optional(),
    /** Where estimatedIndividualFare came from, e.g. "Lowest fare seen on airline site, 2026-12-10". */
    individualFareBasis: z.string().trim().min(1).max(200).nullable().optional(),
    individualFareObservedAt: IsoDate.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateGroupInput = z.infer<typeof UpdateGroupInput>;

export const CreateQuoteInput = z
  .object({
    airline: z.string().trim().min(2).max(60),
    flightDetails: z.string().trim().max(200).optional(),
    /** All-inclusive airline group fare per seat (paise). */
    farePerSeat: Paise.refine((v) => v > 0, 'Must be greater than zero'),
    seatsOffered: z.number().int().min(1).max(500).optional(),
    validUntil: IsoDateTime,
    conditions: z.string().trim().max(2000).optional(),
    // Itemised, airline-specific terms. Always entered by an admin from the airline's offer;
    // the service never assumes deposit percentages or deadlines.
    baseFarePerSeat: Paise.optional(),
    taxesAndFeesPerSeat: Paise.optional(),
    /** Deposit the airline asks for, basis points of the fare (2500 = 25%). */
    depositPercentBps: z.number().int().min(0).max(10_000).optional(),
    balanceDueAt: IsoDateTime.optional(),
    nameSubmissionDeadline: IsoDateTime.optional(),
    cancellationTerms: z.string().trim().max(2000).optional(),
    /** e.g. "6E 2134". */
    flightNumber: z.string().trim().min(2).max(12).optional(),
    /** Best fare one traveller could get on their own when this quote was logged (paise). */
    bestIndividualFareAtQuote: Paise.optional(),
    bestIndividualFareObservedAt: IsoDateTime.optional(),
  })
  .refine(
    (v) =>
      v.baseFarePerSeat === undefined ||
      v.taxesAndFeesPerSeat === undefined ||
      v.baseFarePerSeat + v.taxesAndFeesPerSeat === v.farePerSeat,
    {
      message: 'Base fare plus taxes and fees must equal the fare per seat',
      path: ['taxesAndFeesPerSeat'],
    },
  );
export type CreateQuoteInput = z.infer<typeof CreateQuoteInput>;

export const QuoteDecision = z.enum(['CONFIRM', 'REJECT']);
/** Full name exactly as printed on the traveller's government photo ID. */
export const GovernmentIdName = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2)
      .max(80)
      .regex(/^[\p{L}\p{M} .'-]+$/u, 'Use letters, spaces, dots, apostrophes and hyphens only'),
  );

export const RespondToQuoteInput = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('CONFIRM'),
    /** One entry per seat held, names exactly as on government ID. */
    passengers: z
      .array(z.object({ fullName: GovernmentIdName }))
      .min(1)
      .max(9),
    /** Explicit attestation; the UI checkbox must not be pre-ticked. */
    namesMatchGovernmentId: z.literal(true),
  }),
  z.object({ decision: z.literal('REJECT') }),
]);
export type RespondToQuoteInput = z.infer<typeof RespondToQuoteInput>;

export const FareBreakdownDto = z.object({
  seats: z.number(),
  individualFareTotal: z.number(),
  groupFareTotal: z.number(),
  platformFeeTotal: z.number(),
  feeTax: z.number(),
  totalPayable: z.number(),
  estimatedSaving: z.number(),
  isSaving: z.boolean(),
});

export const GroupDto = z.object({
  id: z.string(),
  title: z.string(),
  originCode: z.string(),
  destinationCode: z.string(),
  travelDate: z.string(),
  returnDate: z.string().nullable(),
  preferredAirline: z.string().nullable(),
  minGroupSize: z.number(),
  targetSize: z.number(),
  seatsTaken: z.number(),
  memberCount: z.number(),
  estimatedIndividualFare: z.number().nullable(),
  individualFareBasis: z.string().nullable(),
  individualFareObservedAt: z.string().nullable(),
  /** False when an individual-fare estimate exists without a recorded basis. */
  fareEstimateHasBasis: z.boolean(),
  targetGroupFare: z.number().nullable(),
  bookingDeadline: z.string(),
  status: z.string(),
  isDemo: z.boolean(),
  createdAt: z.string(),
  /**
   * Fare breakdown for the caller's seats (1 seat when not a member), present only when both an
   * individual-fare estimate and a group fare (active airline quote, else target estimate) are known.
   */
  fareEstimate: FareBreakdownDto.nullable().optional(),
  /** QUOTE when fareEstimate uses an admin-entered airline quote, ESTIMATE otherwise. */
  fareBasis: z.enum(['ESTIMATE', 'QUOTE']).nullable().optional(),
  /** Present when the caller is authenticated. */
  myMembership: z
    .object({ seats: z.number(), status: z.string(), quoteDecision: z.string().nullable() })
    .nullable()
    .optional(),
  activeQuote: z
    .object({
      id: z.string(),
      airline: z.string(),
      flightDetails: z.string().nullable(),
      farePerSeat: z.number(),
      validUntil: z.string(),
      conditions: z.string().nullable(),
      baseFarePerSeat: z.number().nullable(),
      taxesAndFeesPerSeat: z.number().nullable(),
      depositPercentBps: z.number().nullable(),
      balanceDueAt: z.string().nullable(),
      nameSubmissionDeadline: z.string().nullable(),
      cancellationTerms: z.string().nullable(),
      flightNumber: z.string().nullable(),
      bestIndividualFareAtQuote: z.number().nullable(),
      bestIndividualFareObservedAt: z.string().nullable(),
    })
    .nullable()
    .optional(),
});
export type GroupDto = z.infer<typeof GroupDto>;

export const FeaturedGroupsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(24).default(6),
});
export type FeaturedGroupsQuery = z.infer<typeof FeaturedGroupsQuery>;

export const GroupListDto = z.object({ groups: z.array(GroupDto) });
export type GroupListDto = z.infer<typeof GroupListDto>;

/** Co-traveller view: never includes contact details. Non-members only get the count. */
export const GroupMembersDto = z.object({
  count: z.number(),
  members: z
    .array(
      z.object({
        /** "Asha R." when the member opted in to sharing their name, otherwise "Traveller". */
        displayName: z.string(),
        seats: z.number(),
        joinedAt: z.string(),
      }),
    )
    .optional(),
});
export type GroupMembersDto = z.infer<typeof GroupMembersDto>;

export const QuoteStatus = z.enum(['ACTIVE', 'SUPERSEDED', 'EXPIRED']);
export const QuoteDto = z.object({
  id: z.string(),
  groupId: z.string(),
  airline: z.string(),
  flightDetails: z.string().nullable(),
  farePerSeat: z.number(),
  seatsOffered: z.number().nullable(),
  validUntil: z.string(),
  conditions: z.string().nullable(),
  baseFarePerSeat: z.number().nullable(),
  taxesAndFeesPerSeat: z.number().nullable(),
  depositPercentBps: z.number().nullable(),
  balanceDueAt: z.string().nullable(),
  nameSubmissionDeadline: z.string().nullable(),
  cancellationTerms: z.string().nullable(),
  flightNumber: z.string().nullable(),
  bestIndividualFareAtQuote: z.number().nullable(),
  bestIndividualFareObservedAt: z.string().nullable(),
  status: QuoteStatus,
  createdAt: z.string(),
});
export type QuoteDto = z.infer<typeof QuoteDto>;

export const BookingStatus = z.enum(['CONFIRMED', 'DECLINED', 'BOOKED', 'CANCELLED']);
export type BookingStatus = z.infer<typeof BookingStatus>;

export const BookingRequestDto = z.object({
  id: z.string(),
  groupId: z.string(),
  quoteId: z.string(),
  userId: z.string(),
  seats: z.number(),
  status: BookingStatus,
  /** SIMULATED: a commitment was recorded, no money moved. NONE: nothing recorded (declined). */
  paymentStatus: z.enum(['NONE', 'SIMULATED']),
  farePerSeat: z.number(),
  groupFareTotal: z.number(),
  platformFeeTotal: z.number(),
  feeTax: z.number(),
  totalPayable: z.number(),
  /** Null when no individual-fare estimate was known at decision time. */
  individualFareTotal: z.number().nullable(),
  estimatedSaving: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  group: z.object({
    title: z.string(),
    originCode: z.string(),
    destinationCode: z.string(),
    travelDate: z.string(),
    status: z.string(),
  }),
});
export type BookingRequestDto = z.infer<typeof BookingRequestDto>;

export const BookingListDto = z.object({ bookings: z.array(BookingRequestDto) });

/** Admin view of a booking request, including passenger names as on government ID. */
export const AdminBookingDto = BookingRequestDto.extend({
  passengerNames: z.array(z.string()).nullable(),
});
export type AdminBookingDto = z.infer<typeof AdminBookingDto>;

export const UpdateBookingStatusInput = z.object({ status: BookingStatus });
export type UpdateBookingStatusInput = z.infer<typeof UpdateBookingStatusInput>;

export const AdminBookingsQuery = z.object({
  status: BookingStatus.optional(),
  groupId: Uuid.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AdminBookingsQuery = z.infer<typeof AdminBookingsQuery>;

export const AdminGroupsPage = z.object({
  groups: z.array(GroupDto),
  /** Opaque keyset cursor for the next page; null on the last page. */
  nextCursor: z.string().nullable(),
});
export type AdminGroupsPage = z.infer<typeof AdminGroupsPage>;

/** Admin-only: full passenger details for airline manifests. */
export const PassengerDto = z.object({
  memberId: z.string(),
  userId: z.string(),
  fullName: z.string(),
  contactPhone: z.string().nullable(),
  seats: z.number(),
  status: z.enum(['ACTIVE', 'LEFT', 'DROPPED']),
  quoteDecision: QuoteDecision.nullable(),
  maxAcceptableFare: z.number().nullable(),
  joinedAt: z.string(),
  /** Names as on government ID from the member's booking request for the active quote. */
  passengerNames: z.array(z.string()).nullable(),
});
export type PassengerDto = z.infer<typeof PassengerDto>;

export const AdminStatsDto = z.object({
  activeGroups: z.number(),
  totalGroups: z.number(),
  /** Sum of seats held by ACTIVE members. */
  passengersGrouped: z.number(),
  groupsByStatus: z.record(z.string(), z.number()),
  popularRoutes: z.array(
    z.object({
      originCode: z.string(),
      destinationCode: z.string(),
      groups: z.number(),
      seats: z.number(),
    }),
  ),
  /** Groups that ever reached each stage (status history or current status). */
  conversion: z.object({
    created: z.number(),
    reachedMinimum: z.number(),
    quoted: z.number(),
    booked: z.number(),
  }),
  /** Oldest first; weeks start on Monday (IST). */
  groupsCreatedPerWeek: z.array(z.object({ weekStart: z.string(), count: z.number() })),
});
export type AdminStatsDto = z.infer<typeof AdminStatsDto>;
