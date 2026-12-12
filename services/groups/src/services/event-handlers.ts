import type { DomainEvent, EventOf } from '@ft/contracts';
import { checkLeaveEligibility, type GroupStatus } from '@ft/domain';
import type { EventHandler, Executor } from '@ft/platform';
import { repositories } from '../repositories/drizzle';
import type { PaymentProvider } from './payment';
import { DATA_SHARING_PURPOSE } from './quote.service';
import { releaseMembership } from './workflow';

export interface EventHandlerDeps {
  clock: () => Date;
  payments: PaymentProvider;
}

/**
 * Events this service consumes from other services. Runs inside the consumer's transaction,
 * after the event id was recorded, so each event applies exactly once.
 */
export function createEventHandler(deps: EventHandlerDeps): EventHandler {
  return async (event: DomainEvent, tx: Executor) => {
    switch (event.type) {
      case 'user.erased':
        return eraseUser(tx, event.payload.userId, deps);
      case 'user.consent_withdrawn':
      case 'user.consent_granted':
        return applyConsentChange(tx, event, deps);
      default:
        return;
    }
  };
}

/**
 * DPDP consent withdrawal (security review F8d). The latest state per user and purpose is kept
 * with identity's version, so an older event (late, repeated, or redelivered after its dedupe row
 * was purged) never overrides a newer one. When group-booking-data-sharing is withdrawn, groups
 * stops using the user's data for the airline:
 * - unbooked confirmations (status CONFIRMED) are cancelled, their simulated commitments released
 *   and the member's decision reset, so no names can be sent later; the membership and its seats
 *   stay (the user can give consent again and re-confirm while the quote is open);
 * - passenger names are dropped from every request except BOOKED ones, which were already given
 *   to the airline (kept for legal obligations, as with erasure);
 * - new confirmations are refused with 422 CONSENT_REQUIRED (QuoteService.respond).
 * A newer user.consent_granted lets the user confirm again; nothing else is restored.
 * Lock order as everywhere: user (advisory), then group (FOR UPDATE), then member, then booking.
 */
async function applyConsentChange(
  tx: Executor,
  event: EventOf<'user.consent_withdrawn'> | EventOf<'user.consent_granted'>,
  deps: EventHandlerDeps,
): Promise<void> {
  const now = deps.clock();
  const r = repositories(tx, deps.clock);
  const { userId, purpose, version } = event.payload;
  const granted = event.type === 'user.consent_granted';
  await r.members.lockUser(userId);
  const applied = await r.consents.apply({ userId, purpose, granted, version, now });
  if (!applied || granted || purpose !== DATA_SHARING_PURPOSE) return;

  for (const member of await r.members.listActiveForUser(userId)) {
    const grp = await r.groups.findByIdForUpdate(member.groupId);
    if (!grp) continue;
    // Member row before booking rows. A BOOKED request keeps the member's decision.
    if (member.quoteDecision === 'CONFIRM' && !(await r.bookings.hasBookedForMember(member.id))) {
      await r.members.setDecision(member.id, null, null);
    }
    for (const bk of await r.bookings.cancelConfirmedForMember(member.id, now)) {
      if (bk.paymentReference) await deps.payments.releaseCommitment(bk.paymentReference);
    }
  }
  await r.bookings.dropUnbookedNamesForUser(userId);
}

/**
 * DPDP right to erasure (security review F8b/c).
 * - The user id goes into erased_users, so any later request with a still-valid token gets 401.
 * - Every ACTIVE membership the user could leave is marked LEFT through the same seat-accounting
 *   path as leave (seats released, CONFIRMED requests cancelled, automatic status rule). A
 *   membership holding ticketed seats (BOOKED request or BOOKING_CONFIRMED group) stays ACTIVE so
 *   the seats are never resold; it is anonymised like the rest. No event names the erased user,
 *   so notifications never creates new inbox rows for them.
 * - Names, phone and price preference are removed from every membership row. Passenger names
 *   are dropped from every request except BOOKED ones, which are part of a contract submitted to
 *   an airline (retention for legal obligations; confirm the period with counsel).
 * Lock order: user (advisory), then each group (FOR UPDATE), then member, then booking.
 */
async function eraseUser(tx: Executor, userId: string, deps: EventHandlerDeps): Promise<void> {
  const now = deps.clock();
  const r = repositories(tx, deps.clock);
  await r.members.lockUser(userId);
  await r.erasedUsers.add(userId, now);
  for (const member of await r.members.listActiveForUser(userId)) {
    const grp = await r.groups.findByIdForUpdate(member.groupId);
    if (!grp) continue;
    // Release only what the user could have released by leaving: seats already ticketed with the
    // airline (a BOOKED request, or a BOOKING_CONFIRMED group) stay counted, so they are never
    // offered again. That membership is still anonymised below.
    const canRelease = checkLeaveEligibility({
      status: grp.status as GroupStatus,
      isMember: true,
      hasBookedRequest: await r.bookings.hasBookedForMember(member.id),
    }).ok;
    if (canRelease) await releaseMembership(r, deps.payments, member, { now, announce: false });
  }
  await r.members.anonymiseUser(userId);
  await r.bookings.dropUnbookedNamesForUser(userId);
}
