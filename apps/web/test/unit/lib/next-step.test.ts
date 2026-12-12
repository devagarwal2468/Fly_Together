import { describe, expect, it } from 'vitest';
import { nextStep } from '@/lib/next-step';

const base = { seatsTaken: 7, minGroupSize: 10, bookingDeadline: '2026-10-16T18:29:00Z' };

describe('nextStep', () => {
  it('counts travellers still needed while gathering', () => {
    expect(nextStep({ ...base, status: 'GATHERING' }).now).toMatch(/^3 more travellers are needed/);
    expect(nextStep({ ...base, seatsTaken: 9, status: 'GATHERING' }).now).toMatch(
      /^1 more traveller is needed/,
    );
  });

  it('asks a member to respond when a quote is active and undecided', () => {
    const s = nextStep({
      ...base,
      status: 'QUOTE_RECEIVED',
      myMembership: { seats: 2, quoteDecision: null },
      activeQuote: { validUntil: '2026-10-15T08:30:00Z' },
    });
    expect(s.actionNeeded).toBe(true);
    expect(s.you).toContain('Thu, 15 Oct');
    expect(s.you).toContain('14:00 IST');
  });

  it('does not ask again after the member confirmed', () => {
    const s = nextStep({
      ...base,
      status: 'PASSENGER_CONFIRMATION',
      myMembership: { seats: 2, quoteDecision: 'CONFIRM' },
      activeQuote: { validUntil: '2026-10-15T08:30:00Z' },
    });
    expect(s.actionNeeded).toBe(false);
    expect(s.you).toMatch(/You confirmed/);
  });

  it('explains a cancelled group without blame or charges', () => {
    expect(nextStep({ ...base, status: 'CANCELLED' }).you).toMatch(/Nothing is owed/);
  });
});
