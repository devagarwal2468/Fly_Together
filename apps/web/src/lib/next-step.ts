import { asGroupStatus } from './status';
import { formatDeadline } from './format';

export interface NextStepInput {
  status: string;
  seatsTaken: number;
  minGroupSize: number;
  bookingDeadline: string;
  myMembership?: { seats: number; quoteDecision?: string | null } | null;
  activeQuote?: { validUntil: string } | null;
}

export interface NextStep {
  /** What is happening now. */
  now: string;
  /** What the person needs to do, if anything. */
  you: string;
  actionNeeded: boolean;
}

/** The "what happens now / what you need to do" copy for a group (design spec §2.1 principle 5). */
export function nextStep(g: NextStepInput): NextStep {
  const member = g.myMembership ?? null;
  const decided = member?.quoteDecision ?? null;
  const remaining = Math.max(g.minGroupSize - g.seatsTaken, 0);
  switch (asGroupStatus(g.status)) {
    case 'GATHERING':
      return {
        now: `${remaining} more ${remaining === 1 ? 'traveller is' : 'travellers are'} needed before we can ask airlines for a group fare.`,
        you: member
          ? 'Nothing to do. Invite family or friends flying the same route to fill the group sooner.'
          : `Join before ${formatDeadline(g.bookingDeadline)} if this trip fits you.`,
        actionNeeded: false,
      };
    case 'MIN_REACHED':
      return {
        now: 'The group has reached its minimum. Our team will request airline quotes next.',
        you: member
          ? 'Nothing to do yet. We will notify you when a quote arrives.'
          : 'You can still join while seats are open.',
        actionNeeded: false,
      };
    case 'REQUESTING_QUOTES':
      return {
        now: 'Our team has asked airlines for a group quote. Airlines decide how long this takes.',
        you: member
          ? 'Nothing to do yet. We will notify you when a quote arrives.'
          : 'You can still join while seats are open.',
        actionNeeded: false,
      };
    case 'QUOTE_RECEIVED':
    case 'PASSENGER_CONFIRMATION': {
      const until = g.activeQuote ? formatDeadline(g.activeQuote.validUntil) : null;
      if (member && !decided && g.activeQuote) {
        return {
          now: 'An airline quote is in. Review the fare and terms.',
          you: `Confirm your seats with names as on ID, or decline${until ? `, by ${until}` : ''}.`,
          actionNeeded: true,
        };
      }
      if (member && decided === 'CONFIRM') {
        return {
          now: 'Members are confirming seats.',
          you: 'You confirmed. We will tell you when the booking is recorded.',
          actionNeeded: false,
        };
      }
      if (member && decided === 'REJECT') {
        return {
          now: 'Members are confirming seats.',
          you: 'You declined this quote. Your seats were not committed.',
          actionNeeded: false,
        };
      }
      return {
        now: 'An airline quote is being reviewed by members.',
        you: 'Joining is closed at this stage.',
        actionNeeded: false,
      };
    }
    case 'BOOKING_CONFIRMED':
      return {
        now: 'The group booking is recorded. In this MVP no ticket is issued and no money moves.',
        you: member
          ? 'Check your bookings page for the recorded details.'
          : 'This group is complete.',
        actionNeeded: false,
      };
    case 'CANCELLED':
      return {
        now: 'This group was closed without a booking.',
        you: 'Nothing is owed. Search for another group on this route.',
        actionNeeded: false,
      };
  }
}
