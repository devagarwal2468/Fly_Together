import { describe, expect, it } from 'vitest';
import {
  AdminBookingsQuery,
  AdminStatsDto,
  BookingRequestDto,
  FeaturedGroupsQuery,
  GroupDto,
  GroupMembersDto,
  PassengerDto,
  UpdateBookingStatusInput,
  UpdateGroupInput,
  CreateQuoteInput,
  RespondToQuoteInput,
} from '../src/index';

describe('UpdateGroupInput', () => {
  it('accepts the demo flag on its own', () => {
    expect(UpdateGroupInput.parse({ isDemo: true })).toEqual({ isDemo: true });
  });
  it('still refuses an empty update', () => {
    expect(UpdateGroupInput.safeParse({}).success).toBe(false);
  });
});

describe('FeaturedGroupsQuery', () => {
  it('defaults to 6 and caps the page size', () => {
    expect(FeaturedGroupsQuery.parse({}).limit).toBe(6);
    expect(FeaturedGroupsQuery.parse({ limit: '3' }).limit).toBe(3);
    expect(FeaturedGroupsQuery.safeParse({ limit: '500' }).success).toBe(false);
  });
});

describe('GroupMembersDto', () => {
  it('allows a count-only view for non-members', () => {
    expect(GroupMembersDto.parse({ count: 4 })).toEqual({ count: 4 });
  });
  it('never carries contact details', () => {
    const parsed = GroupMembersDto.parse({
      count: 1,
      members: [
        {
          displayName: 'Asha R.',
          seats: 2,
          joinedAt: '2027-01-01T00:00:00.000Z',
          contactPhone: 'x',
        },
      ],
    });
    expect(parsed.members?.[0]).not.toHaveProperty('contactPhone');
  });
});

describe('admin DTOs', () => {
  it('validates booking status updates', () => {
    expect(UpdateBookingStatusInput.parse({ status: 'BOOKED' })).toEqual({ status: 'BOOKED' });
    expect(UpdateBookingStatusInput.safeParse({ status: 'PAID' }).success).toBe(false);
  });
  it('parses admin booking filters', () => {
    const q = AdminBookingsQuery.parse({ status: 'CONFIRMED' });
    expect(q).toMatchObject({ status: 'CONFIRMED', limit: 50 });
    expect(AdminBookingsQuery.safeParse({ groupId: 'not-a-uuid' }).success).toBe(false);
  });
  it('exposes the expected shapes', () => {
    expect(Object.keys(GroupDto.shape)).toEqual(
      expect.arrayContaining(['fareEstimate', 'fareBasis', 'activeQuote', 'myMembership']),
    );
    expect(Object.keys(BookingRequestDto.shape)).toEqual(
      expect.arrayContaining(['totalPayable', 'paymentStatus', 'estimatedSaving', 'group']),
    );
    expect(Object.keys(PassengerDto.shape)).toEqual(
      expect.arrayContaining(['fullName', 'contactPhone', 'seats', 'quoteDecision', 'joinedAt']),
    );
    expect(Object.keys(AdminStatsDto.shape)).toEqual([
      'activeGroups',
      'totalGroups',
      'passengersGrouped',
      'groupsByStatus',
      'popularRoutes',
      'conversion',
      'groupsCreatedPerWeek',
    ]);
  });
});

describe('CreateQuoteInput: itemised, airline-specific terms', () => {
  const base = {
    airline: 'IndiGo',
    farePerSeat: 450_000,
    validUntil: '2027-02-01T12:00:00+05:30',
  };
  it('keeps the original minimal quote valid', () => {
    expect(CreateQuoteInput.safeParse(base).success).toBe(true);
  });
  it('accepts every optional term entered by the admin', () => {
    const q = CreateQuoteInput.parse({
      ...base,
      baseFarePerSeat: 380_000,
      taxesAndFeesPerSeat: 70_000,
      depositPercentBps: 2_500,
      balanceDueAt: '2027-02-10T23:59:00+05:30',
      nameSubmissionDeadline: '2027-02-20T23:59:00+05:30',
      cancellationTerms: 'Deposit non-refundable.',
      flightNumber: '6E 2134',
      bestIndividualFareAtQuote: 520_000,
      bestIndividualFareObservedAt: '2027-01-15T10:00:00+05:30',
    });
    expect(q.flightNumber).toBe('6E 2134');
  });
  it('requires base fare + taxes to equal the fare per seat when both are given', () => {
    const r = CreateQuoteInput.safeParse({
      ...base,
      baseFarePerSeat: 380_000,
      taxesAndFeesPerSeat: 60_000,
    });
    expect(r.success).toBe(false);
    // One part alone is fine.
    expect(CreateQuoteInput.safeParse({ ...base, baseFarePerSeat: 380_000 }).success).toBe(true);
  });
  it('bounds deposit percent and flight number length', () => {
    expect(CreateQuoteInput.safeParse({ ...base, depositPercentBps: 10_001 }).success).toBe(false);
    expect(CreateQuoteInput.safeParse({ ...base, flightNumber: '6E 2134 / AI 101' }).success).toBe(
      false,
    );
  });
});

describe('RespondToQuoteInput: names as on government ID', () => {
  it('needs nothing extra to reject', () => {
    expect(RespondToQuoteInput.parse({ decision: 'REJECT' })).toEqual({ decision: 'REJECT' });
  });
  it('requires passenger names and an explicit attestation to confirm', () => {
    expect(RespondToQuoteInput.safeParse({ decision: 'CONFIRM' }).success).toBe(false);
    expect(
      RespondToQuoteInput.safeParse({
        decision: 'CONFIRM',
        passengers: [{ fullName: 'Asha Rawat' }],
        namesMatchGovernmentId: false,
      }).success,
    ).toBe(false);
    const ok = RespondToQuoteInput.parse({
      decision: 'CONFIRM',
      passengers: [{ fullName: '  Asha  Rawat ' }],
      namesMatchGovernmentId: true,
    });
    expect(ok).toMatchObject({ passengers: [{ fullName: 'Asha Rawat' }] });
  });
  it('rejects names that cannot be on an ID', () => {
    for (const fullName of ['A', '<b>x</b>', 'x'.repeat(81)]) {
      expect(
        RespondToQuoteInput.safeParse({
          decision: 'CONFIRM',
          passengers: [{ fullName }],
          namesMatchGovernmentId: true,
        }).success,
      ).toBe(false);
    }
  });
});

describe('honest comparison basis', () => {
  it('lets admins record where the individual fare came from', () => {
    const u = UpdateGroupInput.parse({
      estimatedIndividualFare: 520_000,
      individualFareBasis: 'Lowest fare seen on airline site, 2026-12-10',
      individualFareObservedAt: '2026-12-10',
    });
    expect(u.individualFareObservedAt).toBe('2026-12-10');
    expect(UpdateGroupInput.safeParse({ individualFareBasis: 'x'.repeat(201) }).success).toBe(
      false,
    );
  });
  it('exposes the basis on GroupDto', () => {
    expect(Object.keys(GroupDto.shape)).toEqual(
      expect.arrayContaining([
        'individualFareBasis',
        'individualFareObservedAt',
        'fareEstimateHasBasis',
      ]),
    );
  });
});
