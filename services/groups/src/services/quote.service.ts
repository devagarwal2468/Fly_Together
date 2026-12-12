import { randomUUID } from 'node:crypto';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '@ft/platform';
import type {
  BookingRequestDto,
  CreateQuoteInput,
  QuoteDto,
  RespondToQuoteInput,
} from '@ft/contracts';
import type { GroupStatus } from '@ft/domain';
import type { BookingRow, QuoteRow } from '../db/schema';
import type { Repositories } from '../repositories/types';
import { lockActor } from './actor-lock';
import type { Actor, ServiceContext } from './context';
import { fareSnapshot } from './fares';
import { routeCode, toBookingDto, toQuoteDto } from './mappers';
import { changeStatus, recipients } from './workflow';

const QUOTABLE: readonly GroupStatus[] = [
  'REQUESTING_QUOTES',
  'QUOTE_RECEIVED',
  'PASSENGER_CONFIRMATION',
];
const RESPONDABLE: readonly GroupStatus[] = ['QUOTE_RECEIVED', 'PASSENGER_CONFIRMATION'];

const date = (s: string | undefined) => (s === undefined ? null : new Date(s));

/**
 * The group's active quote, or 422: QUOTE_EXPIRED when the latest quote ran past valid_until
 * (findActive hides it; its status may still read ACTIVE until the hourly job records EXPIRED),
 * NO_ACTIVE_QUOTE otherwise.
 */
export async function requireActiveQuote(
  r: Repositories,
  groupId: string,
  noQuoteMessage: string,
): Promise<QuoteRow> {
  const quote = await r.quotes.findActive(groupId);
  if (quote) return quote;
  const latest = await r.quotes.findLatest(groupId);
  if (latest?.status === 'EXPIRED' || latest?.status === 'ACTIVE') {
    throw new BusinessRuleError('QUOTE_EXPIRED', 'The airline quote has expired');
  }
  throw new BusinessRuleError('NO_ACTIVE_QUOTE', noQuoteMessage);
}

/** The consent that covers giving passenger names to the airline (DPDP, F8d). */
export const DATA_SHARING_PURPOSE = 'group-booking-data-sharing';

const consentRequired = () =>
  new BusinessRuleError(
    'CONSENT_REQUIRED',
    'You withdrew your consent to share booking details with the airline, so we cannot take ' +
      'passenger names for this booking. To confirm, give that consent again under Profile and ' +
      'privacy. You can still decline the quote.',
  );

const bookingLocked = () =>
  new BusinessRuleError(
    'BOOKING_LOCKED',
    'This booking is confirmed with the airline; decisions and passenger names are locked',
  );

/**
 * Retires the group's active quote (SUPERSEDED): members must decide again and open
 * confirmations for it are cancelled (their simulated commitments released).
 */
export async function retireActiveQuote(
  r: Repositories,
  ctx: ServiceContext,
  groupId: string,
  now: Date,
): Promise<void> {
  const old = await r.quotes.supersedeActive(groupId);
  if (!old) return;
  await r.members.resetDecisions(groupId);
  await releaseAll(ctx, await r.bookings.cancelConfirmedForQuote(old.id, now));
}

export async function releaseAll(ctx: ServiceContext, rows: BookingRow[]): Promise<void> {
  for (const row of rows) {
    if (row.paymentReference) await ctx.payments.releaseCommitment(row.paymentReference);
  }
}

export class QuoteService {
  constructor(private readonly ctx: ServiceContext) {}

  /** Admin enters an airline quote. Replaces any active quote. */
  async addQuote(groupId: string, input: CreateQuoteInput, actor: Actor): Promise<QuoteDto> {
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      let grp = await r.groups.findByIdForUpdate(groupId);
      if (!grp) throw new NotFoundError('Group not found');
      if (!QUOTABLE.includes(grp.status as GroupStatus)) {
        throw new BusinessRuleError(
          'QUOTE_NOT_ALLOWED',
          'Quotes can be added once the group is requesting quotes, and before booking',
        );
      }
      const validUntil = new Date(input.validUntil);
      if (validUntil.getTime() <= now.getTime()) {
        throw new BusinessRuleError(
          'QUOTE_ALREADY_EXPIRED',
          'This quote is already past its validity',
        );
      }
      await retireActiveQuote(r, this.ctx, groupId, now);
      const quote = await r.quotes.insert({
        groupId,
        airline: input.airline,
        flightDetails: input.flightDetails ?? null,
        farePerSeat: input.farePerSeat,
        seatsOffered: input.seatsOffered ?? null,
        validUntil,
        conditions: input.conditions ?? null,
        baseFarePerSeat: input.baseFarePerSeat ?? null,
        taxesAndFeesPerSeat: input.taxesAndFeesPerSeat ?? null,
        depositPercentBps: input.depositPercentBps ?? null,
        balanceDueAt: date(input.balanceDueAt),
        nameSubmissionDeadline: date(input.nameSubmissionDeadline),
        cancellationTerms: input.cancellationTerms ?? null,
        flightNumber: input.flightNumber ?? null,
        bestIndividualFareAtQuote: input.bestIndividualFareAtQuote ?? null,
        bestIndividualFareObservedAt: date(input.bestIndividualFareObservedAt),
        createdBy: actor.userId,
        createdAt: now,
      });
      const to = await recipients(r, groupId);
      if (grp.status === 'REQUESTING_QUOTES') {
        grp = await changeStatus(r, grp, 'QUOTE_RECEIVED', {
          note: `Quote received from ${input.airline}`,
          changedBy: actor.userId,
          now,
          recipientUserIds: to,
        });
      }
      await r.events.publish('group.quote_added', {
        groupId,
        route: routeCode(grp),
        recipientUserIds: to,
        quoteId: quote.id,
        airline: quote.airline,
        farePerSeat: quote.farePerSeat,
        validUntil: quote.validUntil.toISOString(),
      });
      return toQuoteDto(quote);
    });
  }

  /**
   * A member confirms (with names as on government ID) or rejects the active quote. Confirming
   * needs the group-booking-data-sharing consent (F8d): 422 CONSENT_REQUIRED after a withdrawal.
   */
  async respond(
    groupId: string,
    input: RespondToQuoteInput,
    actor: Actor,
  ): Promise<BookingRequestDto> {
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      // User lock first (user → group): the consent-withdrawal handler takes the same lock, so a
      // confirmation either commits before it (and is then cancelled by it) or sees it.
      await lockActor(r, actor.userId);
      const grp = await r.groups.findByIdForUpdate(groupId);
      if (!grp) throw new NotFoundError('Group not found');
      if (grp.status === 'BOOKING_CONFIRMED') throw bookingLocked();
      if (!RESPONDABLE.includes(grp.status as GroupStatus)) {
        throw new BusinessRuleError(
          'QUOTE_RESPONSE_CLOSED',
          'This group is not collecting responses to a quote right now',
        );
      }
      const member = await r.members.findActive(groupId, actor.userId);
      if (!member) throw new ForbiddenError('Only members of this group can respond to its quote');
      if (
        input.decision === 'CONFIRM' &&
        !(await r.consents.isGranted(actor.userId, DATA_SHARING_PURPOSE))
      ) {
        throw consentRequired();
      }
      // Seats bought from the airline: neither the decision nor the names may change any more.
      if (await r.bookings.hasBookedForMember(member.id)) throw bookingLocked();
      const quote = await requireActiveQuote(r, groupId, 'There is no open quote');
      if (input.decision === 'CONFIRM' && input.passengers.length !== member.seats) {
        throw new ValidationError('Some fields are invalid', [
          {
            path: 'passengers',
            message: `Enter exactly ${member.seats} passenger name(s), one per seat`,
          },
        ]);
      }

      const snapshot = fareSnapshot(
        quote.farePerSeat,
        grp.estimatedIndividualFare,
        member.seats,
        this.ctx.rules,
      );
      const existing = await r.bookings.findForMemberAndQuote(member.id, quote.id);
      if (existing?.paymentReference && existing.status === 'CONFIRMED') {
        await this.ctx.payments.releaseCommitment(existing.paymentReference);
      }
      const id = existing?.id ?? randomUUID();
      let payment: { paymentStatus: 'NONE' | 'SIMULATED'; paymentReference: string | null } = {
        paymentStatus: 'NONE',
        paymentReference: null,
      };
      if (input.decision === 'CONFIRM') {
        const c = await this.ctx.payments.recordCommitment({
          bookingRequestId: id,
          userId: actor.userId,
          amountPaise: snapshot.totalPayable,
        });
        payment = { paymentStatus: c.paymentStatus, paymentReference: c.reference };
      }
      const write = {
        id,
        groupId,
        memberId: member.id,
        userId: actor.userId,
        quoteId: quote.id,
        ...snapshot,
        status: input.decision === 'CONFIRM' ? 'CONFIRMED' : 'DECLINED',
        ...payment,
        passengerNames:
          input.decision === 'CONFIRM' ? input.passengers.map((p) => p.fullName) : null,
        now,
      };
      // Lock order: member row before booking rows.
      await r.members.setDecision(member.id, input.decision, now);
      const row = existing ? await r.bookings.replace(write) : await r.bookings.insert(write);
      if (!row) throw bookingLocked();
      await r.events.publish('group.quote_responded', {
        groupId,
        route: routeCode(grp),
        recipientUserIds: await recipients(r, groupId),
        quoteId: quote.id,
        userId: actor.userId,
        decision: input.decision,
      });
      return toBookingDto(await r.bookings.withGroup(row));
    });
  }
}
