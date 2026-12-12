import { z } from 'zod';
import { CityCode, IndianMobile, IsoDate, IsoDateTime, Paise, Seats, Status } from './primitives';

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
  toleranceDays: z.coerce.number().int().min(0).max(3).default(0),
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
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateGroupInput = z.infer<typeof UpdateGroupInput>;

export const CreateQuoteInput = z.object({
  airline: z.string().trim().min(2).max(60),
  flightDetails: z.string().trim().max(200).optional(),
  farePerSeat: Paise.refine((v) => v > 0, 'Must be greater than zero'),
  seatsOffered: z.number().int().min(1).max(500).optional(),
  validUntil: IsoDateTime,
  conditions: z.string().trim().max(2000).optional(),
});
export type CreateQuoteInput = z.infer<typeof CreateQuoteInput>;

export const QuoteDecision = z.enum(['CONFIRM', 'REJECT']);
export const RespondToQuoteInput = z.object({ decision: QuoteDecision });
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
  targetGroupFare: z.number().nullable(),
  bookingDeadline: z.string(),
  status: z.string(),
  isDemo: z.boolean(),
  createdAt: z.string(),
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
    })
    .nullable()
    .optional(),
});
export type GroupDto = z.infer<typeof GroupDto>;
