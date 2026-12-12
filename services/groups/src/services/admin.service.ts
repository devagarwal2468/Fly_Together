import { BusinessRuleError, NotFoundError, ValidationError } from '@ft/platform';
import { assertTransition, InvalidTransitionError, type GroupStatus } from '@ft/domain';
import type {
  AdminGroupsPage,
  GroupDto,
  PassengerDto,
  UpdateGroupInput,
  UpdateStatusInput,
} from '@ft/contracts';
import type { GroupPatch, Repositories } from '../repositories/types';
import type { GroupRow } from '../db/schema';
import type { Actor, ServiceContext } from './context';
import { addDays, istEndOfDay } from './dates';
import { activeQuotesFor, toGroupDto, toPassengerDto } from './mappers';
import { releaseAll, requireActiveQuote, retireActiveQuote } from './quote.service';
import { applyHeadcountRule, changeStatus, recipients } from './workflow';

interface Cursor {
  createdAt: string;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(grp: Pick<GroupRow, 'createdAt' | 'id'>): string {
  return Buffer.from(JSON.stringify({ c: grp.createdAt.toISOString(), i: grp.id })).toString(
    'base64url',
  );
}

export function decodeCursor(raw: string): Cursor {
  try {
    const v = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      c?: unknown;
      i?: unknown;
    };
    if (
      typeof v.c === 'string' &&
      typeof v.i === 'string' &&
      UUID.test(v.i) &&
      !Number.isNaN(Date.parse(v.c))
    ) {
      return { createdAt: new Date(v.c).toISOString(), id: v.i };
    }
  } catch {
    // fall through
  }
  throw new ValidationError('Some fields are invalid', [
    { path: 'cursor', message: 'Invalid cursor' },
  ]);
}

export class AdminService {
  constructor(private readonly ctx: ServiceContext) {}

  async listGroups(q: {
    status?: GroupStatus;
    cursor?: string;
    limit: number;
  }): Promise<AdminGroupsPage> {
    const after = q.cursor ? decodeCursor(q.cursor) : undefined;
    const rows = await this.ctx.uow.read.groups.listPage({
      status: q.status,
      after,
      limit: q.limit + 1,
    });
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    const quoteOf = await activeQuotesFor(this.ctx.uow.read, page);
    return {
      groups: page.map((grp) => toGroupDto(grp, this.ctx.rules, { activeQuote: quoteOf(grp) })),
      nextCursor: rows.length > q.limit && last ? encodeCursor(last) : null,
    };
  }

  async updateGroup(id: string, input: UpdateGroupInput, actor: Actor): Promise<GroupDto> {
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      const grp = await r.groups.findByIdForUpdate(id);
      if (!grp) throw new NotFoundError('Group not found');
      if (grp.status === 'BOOKING_CONFIRMED' || grp.status === 'CANCELLED') {
        throw new BusinessRuleError(
          'GROUP_CLOSED',
          'This group is booked or cancelled; its details can no longer be changed',
        );
      }
      const targetSize = input.targetSize ?? grp.targetSize;
      const minGroupSize = input.minGroupSize ?? grp.minGroupSize;
      if (targetSize < grp.seatsTaken) {
        throw new BusinessRuleError(
          'TARGET_BELOW_SEATS_TAKEN',
          `Target size cannot be below the ${grp.seatsTaken} seats already taken`,
        );
      }
      if (minGroupSize > targetSize) {
        throw new BusinessRuleError(
          'MIN_ABOVE_TARGET',
          'Minimum group size cannot exceed the target size',
        );
      }
      const patch: GroupPatch = {};
      if (input.title !== undefined) patch.title = input.title;
      if (input.minGroupSize !== undefined) patch.minGroupSize = input.minGroupSize;
      if (input.targetSize !== undefined) patch.targetSize = input.targetSize;
      if (input.targetGroupFare !== undefined) patch.targetGroupFare = input.targetGroupFare;
      if (input.isDemo !== undefined) patch.isDemo = input.isDemo;
      if (input.bookingDeadline !== undefined) {
        const deadline = new Date(input.bookingDeadline);
        if (deadline.getTime() <= now.getTime()) {
          throw new BusinessRuleError(
            'DEADLINE_IN_PAST',
            'The booking deadline must be in the future',
          );
        }
        if (deadline.getTime() > istEndOfDay(addDays(grp.travelDate, -1)).getTime()) {
          throw new BusinessRuleError(
            'DEADLINE_AFTER_TRAVEL',
            'The booking deadline must be before the day of travel',
          );
        }
        patch.bookingDeadline = deadline;
      }
      if (input.estimatedIndividualFare !== undefined) {
        patch.estimatedIndividualFare = input.estimatedIndividualFare;
        // A new number without a new source must not inherit the old source.
        if (
          input.estimatedIndividualFare !== grp.estimatedIndividualFare &&
          input.individualFareBasis === undefined
        ) {
          patch.individualFareBasis = null;
          patch.individualFareObservedAt = null;
        }
      }
      if (input.individualFareBasis !== undefined)
        patch.individualFareBasis = input.individualFareBasis;
      if (input.individualFareObservedAt !== undefined) {
        patch.individualFareObservedAt = input.individualFareObservedAt;
      }
      const updated = await r.groups.update(id, patch, now);
      const final = await applyHeadcountRule(r, updated, { changedBy: actor.userId, now });
      return toGroupDto(final, this.ctx.rules, {
        activeQuote: (await r.quotes.findActive(id)) ?? null,
      });
    });
  }

  async changeStatus(id: string, input: UpdateStatusInput, actor: Actor): Promise<GroupDto> {
    const now = this.ctx.clock();
    const to = input.status;
    return this.ctx.uow.transaction(async (r) => {
      let grp = await r.groups.findByIdForUpdate(id);
      if (!grp) throw new NotFoundError('Group not found');
      const from = grp.status as GroupStatus;
      try {
        assertTransition(from, to);
      } catch (err) {
        if (err instanceof InvalidTransitionError) {
          throw new BusinessRuleError('INVALID_TRANSITION', err.message);
        }
        throw err;
      }
      if (to === 'MIN_REACHED' && grp.seatsTaken < grp.minGroupSize) {
        throw new BusinessRuleError(
          'MIN_NOT_REACHED',
          `Only ${grp.seatsTaken} of the minimum ${grp.minGroupSize} seats are taken`,
        );
      }
      const notify = await recipients(r, id);
      const needsQuote =
        to === 'QUOTE_RECEIVED' || to === 'PASSENGER_CONFIRMATION' || to === 'BOOKING_CONFIRMED';
      const activeQuote = needsQuote
        ? await requireActiveQuote(r, id, 'Add an airline quote first')
        : await r.quotes.findActive(id);
      if (to === 'REQUESTING_QUOTES' && activeQuote) {
        await retireActiveQuote(r, this.ctx, id, now);
      }
      if (to === 'CANCELLED') {
        await releaseAll(this.ctx, await r.bookings.cancelConfirmedForGroup(id, now));
      }
      if (to === 'BOOKING_CONFIRMED') {
        grp = await this.confirmBooking(r, grp, activeQuote?.id, now);
      }
      const updated = await changeStatus(r, grp, to, {
        note: input.note ?? null,
        changedBy: actor.userId,
        now,
        recipientUserIds: notify,
      });
      return toGroupDto(updated, this.ctx.rules, {
        activeQuote: (await r.quotes.findActive(id)) ?? null,
      });
    });
  }

  /**
   * Confirmed requests become BOOKED (requests an operator already BOOKED stay so); everyone else
   * (rejected or undecided) is dropped and their seats released.
   */
  private async confirmBooking(
    r: Repositories,
    grp: GroupRow,
    quoteId: string | undefined,
    now: Date,
  ): Promise<GroupRow> {
    const confirmed = quoteId ? await r.bookings.listConfirmedOrBookedForQuote(quoteId) : [];
    const members = await r.members.listActive(grp.id);
    const keep = new Set(confirmed.map((b) => b.memberId));
    const kept = members.filter((m) => keep.has(m.id));
    if (kept.length === 0) {
      throw new BusinessRuleError(
        'NO_CONFIRMED_PASSENGERS',
        'No member has confirmed the quote, so there is nothing to book',
      );
    }
    await r.bookings.markBooked(
      confirmed
        .filter((b) => b.status === 'CONFIRMED' && kept.some((m) => m.id === b.memberId))
        .map((b) => b.id),
      now,
    );
    const dropped = await r.members.markDropped(
      members.filter((m) => !keep.has(m.id)).map((m) => m.id),
      now,
    );
    if (dropped.length === 0) return grp;
    return r.groups.releaseSeats(
      grp.id,
      dropped.reduce((sum, m) => sum + m.seats, 0),
      dropped.length,
      now,
    );
  }

  async passengers(id: string): Promise<{ passengers: PassengerDto[] }> {
    const r = this.ctx.uow.read;
    const grp = await r.groups.findById(id);
    if (!grp) throw new NotFoundError('Group not found');
    const [members, quote] = await Promise.all([r.members.listAll(id), r.quotes.findActive(id)]);
    const bookings = quote ? await r.bookings.listForQuote(quote.id) : [];
    const namesByMember = new Map(
      bookings
        .filter((b) => b.status === 'CONFIRMED' || b.status === 'BOOKED')
        .map((b) => [b.memberId, b.passengerNames ?? null]),
    );
    return {
      passengers: members.map((m) => toPassengerDto(m, namesByMember.get(m.id) ?? null)),
    };
  }
}
