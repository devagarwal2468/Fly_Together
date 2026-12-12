// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FareBreakdown } from '@/components/groups/fare-breakdown';
import type { Group } from '@/lib/server/api/schemas';

afterEach(cleanup);

const base: Group = {
  id: 'g1',
  title: 'Diwali home run',
  originCode: 'BLR',
  destinationCode: 'PAT',
  travelDate: '2027-10-28',
  returnDate: null,
  preferredAirline: null,
  minGroupSize: 10,
  targetSize: 30,
  seatsTaken: 12,
  memberCount: 6,
  estimatedIndividualFare: 1800000,
  targetGroupFare: 1200000,
  bookingDeadline: '2027-09-30T18:29:00.000Z',
  status: 'GATHERING',
  isDemo: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  individualFareBasis: 'Lowest fare seen on airline site',
  individualFareObservedAt: '2026-12-01',
  fareEstimateHasBasis: true,
  fareEstimate: null,
  myMembership: null,
  activeQuote: null,
};

const row = (label: RegExp) => screen.getByText(label).closest('div')!;

describe('<FareBreakdown>', () => {
  it('itemises an estimate: fare, service fee and total, all labelled', () => {
    render(<FareBreakdown group={base} />);
    expect(row(/Group fare × 1/)).toHaveTextContent('₹12,000');
    expect(row(/service fee × 1/)).toHaveTextContent('₹199');
    expect(row(/Total for 1 traveller/)).toHaveTextContent('₹12,199');
    expect(row(/Solo fares × 1/)).toHaveTextContent('₹18,000');
    expect(screen.getAllByRole('button', { name: /estimate/i }).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Quote terms/)).toBeNull();
  });

  it('uses the server breakdown, including tax on the fee, when present', () => {
    render(
      <FareBreakdown
        group={{
          ...base,
          myMembership: { seats: 3, status: 'ACTIVE', quoteDecision: null },
          fareEstimate: {
            seats: 3,
            individualFareTotal: 5400000,
            groupFareTotal: 3600000,
            platformFeeTotal: 59700,
            feeTax: 10746,
            totalPayable: 3670446,
            estimatedSaving: 1729554,
            isSaving: true,
          },
        }}
      />,
    );
    expect(row(/Tax on service fee/)).toHaveTextContent('₹107.46');
    expect(row(/Total for 3 travellers/)).toHaveTextContent('₹36,704');
  });

  it('shows airline quote terms and the quote badge when a quote is active', () => {
    render(
      <FareBreakdown
        group={{
          ...base,
          status: 'QUOTE_RECEIVED',
          activeQuote: {
            id: 'q1',
            airline: 'IndiGo',
            flightDetails: 'BLR 06:10 → PAT 08:45',
            farePerSeat: 1150000,
            validUntil: '2026-12-20T08:30:00.000Z',
            conditions: null,
            baseFarePerSeat: 1000000,
            taxesAndFeesPerSeat: 150000,
            depositPercentBps: 2500,
            balanceDueAt: null,
            nameSubmissionDeadline: '2026-12-22T12:30:00.000Z',
            cancellationTerms: 'Deposit is non-refundable.',
            flightNumber: '6E 123',
            bestIndividualFareAtQuote: null,
            bestIndividualFareObservedAt: null,
          },
        }}
      />,
    );
    expect(row(/Airline base fare/)).toHaveTextContent('₹10,000');
    expect(row(/Airline taxes and fees/)).toHaveTextContent('₹1,500');
    expect(screen.getByText('Quote terms from IndiGo')).toBeInTheDocument();
    expect(screen.getByText('25% of the fare')).toBeInTheDocument();
    expect(screen.getByText('Deposit is non-refundable.')).toBeInTheDocument();
    expect(screen.getByText(/Airline quote · valid till/)).toBeInTheDocument();
  });

  it('says so plainly when there is no fare yet', () => {
    render(<FareBreakdown group={{ ...base, targetGroupFare: null }} />);
    expect(screen.getByText(/No group fare yet/)).toBeInTheDocument();
  });
});
