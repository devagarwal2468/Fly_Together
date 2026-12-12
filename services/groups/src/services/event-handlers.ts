import { eq } from 'drizzle-orm';
import type { DomainEvent } from '@ft/contracts';
import type { Executor } from '@ft/platform';
import { bookingRequests, groupMembers } from '../db/schema';

/**
 * Events this service consumes from other services. Runs inside the consumer's
 * transaction, after the event id was recorded, so each event applies exactly once.
 */
export async function handleIncomingEvent(event: DomainEvent, tx: Executor): Promise<void> {
  if (event.type !== 'user.erased') return;
  const { userId } = event.payload;
  // DPDP right to erasure: remove what identifies the person. Seat counts stay, so groups
  // other travellers rely on are not disturbed.
  await tx
    .update(groupMembers)
    .set({ displayName: 'Deleted user', contactPhone: null, shareNameWithGroup: false })
    .where(eq(groupMembers.userId, userId));
  // Passenger names on requests that never became bookings are no longer needed. Names on
  // BOOKED requests are kept: they are part of a contract submitted to an airline (retention
  // for legal obligations — confirm the period with counsel).
  const requests = await tx
    .select()
    .from(bookingRequests)
    .where(eq(bookingRequests.userId, userId));
  for (const r of requests) {
    if (r.status !== 'BOOKED' && r.passengerNames != null) {
      await tx
        .update(bookingRequests)
        .set({ passengerNames: null })
        .where(eq(bookingRequests.id, r.id));
    }
  }
}
