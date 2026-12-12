import { BusinessRuleError, ConflictError, NotFoundError } from '@ft/platform';
import type {
  AdminBookingDto,
  AdminBookingsQuery,
  BookingRequestDto,
  BookingStatus,
} from '@ft/contracts';
import type { BookingRow } from '../db/schema';
import type { BookingWithGroup, Repositories } from '../repositories/types';
import type { Actor, ServiceContext } from './context';
import { toBookingDto } from './mappers';

/** Admin-allowed booking request transitions. */
const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  CONFIRMED: ['BOOKED', 'CANCELLED'],
  BOOKED: ['CANCELLED'],
  DECLINED: [],
  CANCELLED: [],
};

export const REFUND_POLICY_MESSAGE =
  'This booking is already confirmed with the airline. Refunds follow airline group-fare rules ' +
  'and are handled by support, please contact our support team.';

/** Seats already bought from the airline: the member cannot undo them here. */
const bookingLocked = () => new BusinessRuleError('BOOKING_LOCKED', REFUND_POLICY_MESSAGE);

const toAdminDto = (row: BookingWithGroup): AdminBookingDto => ({
  ...toBookingDto(row),
  passengerNames: row.passengerNames ?? null,
});

export class BookingService {
  constructor(private readonly ctx: ServiceContext) {}

  async mine(actor: Actor): Promise<BookingRequestDto[]> {
    return (await this.ctx.uow.read.bookings.listForUser(actor.userId)).map(toBookingDto);
  }

  /** Cancelling withdraws my confirmation: the member is undecided again and the commitment released. */
  private async cancelRow(r: Repositories, row: BookingRow, now: Date): Promise<BookingRow> {
    // Lock order inside the group lock: member, then booking.
    const member = await r.members.findById(row.memberId);
    const active = await r.quotes.findActive(row.groupId);
    if (member?.status === 'ACTIVE' && active?.id === row.quoteId) {
      await r.members.setDecision(member.id, null, null);
    }
    const updated = await r.bookings.setStatus(row.id, 'CONFIRMED', 'CANCELLED', now);
    if (!updated) throw bookingLocked();
    if (row.paymentReference) await this.ctx.payments.releaseCommitment(row.paymentReference);
    return updated;
  }

  /** Owner only; anyone else gets 404 so booking ids cannot be probed. */
  async cancel(id: string, actor: Actor): Promise<BookingRequestDto> {
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      // F11: lock the group first, then read the booking inside the lock.
      const grp = await r.groups.findByBookingIdForUpdate(id);
      const row = grp ? await r.bookings.findById(id) : undefined;
      if (!grp || !row || row.userId !== actor.userId) throw new NotFoundError('Booking not found');
      if (row.status === 'BOOKED' || grp.status === 'BOOKING_CONFIRMED') throw bookingLocked();
      if (row.status === 'CANCELLED') return toBookingDto(await r.bookings.withGroup(row));
      if (row.status !== 'CONFIRMED') {
        throw new BusinessRuleError(
          'BOOKING_NOT_ACTIVE',
          'Only a confirmed request can be cancelled',
        );
      }
      return toBookingDto(await r.bookings.withGroup(await this.cancelRow(r, row, now)));
    });
  }

  async adminList(q: AdminBookingsQuery): Promise<AdminBookingDto[]> {
    return (await this.ctx.uow.read.bookings.listAdmin(q)).map(toAdminDto);
  }

  async adminUpdate(id: string, status: BookingStatus, _actor: Actor): Promise<AdminBookingDto> {
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      const grp = await r.groups.findByBookingIdForUpdate(id);
      const row = grp ? await r.bookings.findById(id) : undefined;
      if (!row) throw new NotFoundError('Booking not found');
      const from = row.status as BookingStatus;
      if (from === status) return toAdminDto(await r.bookings.withGroup(row));
      if (!BOOKING_TRANSITIONS[from].includes(status)) {
        throw new BusinessRuleError(
          'INVALID_TRANSITION',
          `Cannot move a booking request from ${from} to ${status}`,
        );
      }
      const updated =
        status === 'CANCELLED' && from === 'CONFIRMED'
          ? await this.cancelRow(r, row, now)
          : await r.bookings.setStatus(id, from, status, now);
      if (!updated) throw new ConflictError('BOOKING_CHANGED', 'The booking changed, reload it');
      return toAdminDto(await r.bookings.withGroup(updated));
    });
  }
}
