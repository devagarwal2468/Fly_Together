import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { signPayload } from '@ft/platform';
import { bookingRequests, groupMembers, userConsents } from '../../src/db/schema';
import {
  confirmBody,
  createBody,
  EVENT_SECRET,
  quoteBody,
  startHarness,
  type Harness,
  type TestUser,
} from './harness';

/**
 * F8d: withdrawing the group-booking-data-sharing consent in identity reaches groups as
 * user.consent_withdrawn. Groups then stops using the user's data for the airline: new
 * confirmations (which submit passenger names) are refused with 422 CONSENT_REQUIRED, and
 * unbooked confirmations are cancelled with their names dropped. BOOKED requests are already with
 * the airline and are kept, as erasure does. user.consent_granted allows confirming again.
 */
let h: Harness;
beforeAll(async () => {
  h = await startHarness({ defaultMinGroupSize: 3, defaultTargetSize: 12 });
});
afterAll(async () => h.close());

const DATA = 'group-booking-data-sharing';

async function consentEvent(
  type: 'user.consent_withdrawn' | 'user.consent_granted',
  userId: string,
  version: number,
  purpose: string = DATA,
) {
  const body = JSON.stringify({
    id: randomUUID(),
    type,
    occurredAt: new Date().toISOString(),
    source: 'identity',
    payload: { userId, purpose, version },
  });
  const res = await h.app.inject({
    method: 'POST',
    url: '/internal/events',
    headers: {
      'content-type': 'application/json',
      'x-ft-signature': signPayload(EVENT_SECRET, body),
    },
    payload: body,
  });
  expect(res.statusCode, res.body).toBe(200);
}
const withdraw = (userId: string, version = 2) =>
  consentEvent('user.consent_withdrawn', userId, version);
const grant = (userId: string, version = 3) =>
  consentEvent('user.consent_granted', userId, version);

let route = 0;
const DESTS = ['DEL', 'BOM', 'MAA', 'CCU', 'GOI', 'HYD', 'PAT', 'LKO'];

/** A group with an open quote; asha (2 seats) and ravi (1 seat) are members. */
async function quotedGroup() {
  const asha = await h.user('Asha Rawat');
  const ravi = await h.user('Ravi Kumar');
  const ops = await h.admin();
  const g = (
    await h.call(
      asha,
      'POST',
      '/groups',
      createBody({ seats: 2, destinationCode: DESTS[route++ % DESTS.length] }),
    )
  ).json();
  await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 1 });
  await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, { status: 'REQUESTING_QUOTES' });
  expect((await h.call(ops, 'POST', `/admin/groups/${g.id}/quotes`, quoteBody())).statusCode).toBe(
    201,
  );
  return { groupId: g.id as string, asha, ravi, ops };
}

const confirm = (who: TestUser, groupId: string, seats: number, name: string) =>
  h.call(who, 'POST', `/groups/${groupId}/quote-response`, confirmBody(seats, name));

async function bookingsOf(userId: string, groupId: string) {
  return h.db
    .select()
    .from(bookingRequests)
    .where(and(eq(bookingRequests.userId, userId), eq(bookingRequests.groupId, groupId)));
}

describe('consent withdrawal (F8d)', () => {
  it('refuses a new confirmation with 422 CONSENT_REQUIRED; declining still works', async () => {
    const { groupId, ravi } = await quotedGroup();
    await withdraw(ravi.id);
    const res = await confirm(ravi, groupId, 1, 'Ravi Kumar');
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({ code: 'BUSINESS_RULE', reason: 'CONSENT_REQUIRED' });
    expect(res.json().error.message).toMatch(/consent/i);
    expect(JSON.stringify(await bookingsOf(ravi.id, groupId))).not.toContain('Ravi Kumar');
    const decline = await h.call(ravi, 'POST', `/groups/${groupId}/quote-response`, {
      decision: 'REJECT',
    });
    expect(decline.statusCode).toBe(200);
  });

  it('cancels an unbooked confirmation, drops its names and resets the decision; seats stay held', async () => {
    const { groupId, ravi } = await quotedGroup();
    expect((await confirm(ravi, groupId, 1, 'Ravi Kumar')).statusCode).toBe(200);
    const seatsBefore = (await h.call(undefined, 'GET', `/groups/${groupId}`)).json().seatsTaken;

    await withdraw(ravi.id);

    const [row] = await bookingsOf(ravi.id, groupId);
    expect(row).toMatchObject({ status: 'CANCELLED', passengerNames: null });
    const [member] = await h.db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.userId, ravi.id), eq(groupMembers.groupId, groupId)));
    expect(member).toMatchObject({ status: 'ACTIVE', quoteDecision: null });
    expect((await h.call(undefined, 'GET', `/groups/${groupId}`)).json().seatsTaken).toBe(
      seatsBefore,
    );
  });

  it('keeps a BOOKED request with its names (already with the airline)', async () => {
    const { groupId, asha, ops } = await quotedGroup();
    const booked = (await confirm(asha, groupId, 2, 'Asha Rawat')).json();
    await h.call(ops, 'PATCH', `/admin/bookings/${booked.id}`, { status: 'BOOKED' });
    await withdraw(asha.id);
    const [row] = await bookingsOf(asha.id, groupId);
    expect(row).toMatchObject({
      status: 'BOOKED',
      passengerNames: ['Asha Rawat', 'Asha Rawat B'],
    });
  });

  it('allows confirming again once consent is given again', async () => {
    const { groupId, ravi } = await quotedGroup();
    await withdraw(ravi.id, 2);
    expect((await confirm(ravi, groupId, 1, 'Ravi Kumar')).statusCode).toBe(422);
    await grant(ravi.id, 3);
    const ok = await confirm(ravi, groupId, 1, 'Ravi Kumar');
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'CONFIRMED' });
  });

  it('applies changes by version, so out-of-order and repeated delivery end in the right state', async () => {
    const { groupId, ravi } = await quotedGroup();
    // Withdrawn (v2) then given again (v3), but v3 arrives first.
    await grant(ravi.id, 3);
    expect((await confirm(ravi, groupId, 1, 'Ravi Kumar')).statusCode).toBe(200);
    await withdraw(ravi.id, 2); // stale: ignored, the confirmation stays
    expect((await bookingsOf(ravi.id, groupId))[0]).toMatchObject({
      status: 'CONFIRMED',
      passengerNames: ['Ravi Kumar'],
    });
    const [state] = await h.db
      .select()
      .from(userConsents)
      .where(and(eq(userConsents.userId, ravi.id), eq(userConsents.purpose, DATA)));
    expect(state).toMatchObject({ granted: true, version: 3 });

    // A newer withdrawal (v4) applies; the same change delivered again under a new event id
    // (e.g. after its dedupe row was purged) changes nothing more.
    await withdraw(ravi.id, 4);
    await withdraw(ravi.id, 4);
    expect((await bookingsOf(ravi.id, groupId))[0]).toMatchObject({ status: 'CANCELLED' });
    expect((await confirm(ravi, groupId, 1, 'Ravi Kumar')).statusCode).toBe(422);
    // An old grant (v3 again) cannot re-enable it.
    await grant(ravi.id, 3);
    expect((await confirm(ravi, groupId, 1, 'Ravi Kumar')).statusCode).toBe(422);
  });

  it('does not touch other users or other purposes', async () => {
    const { groupId, asha, ravi } = await quotedGroup();
    expect((await confirm(asha, groupId, 2, 'Asha Rawat')).statusCode).toBe(200);
    await withdraw(ravi.id);
    await consentEvent('user.consent_withdrawn', asha.id, 2, 'account');
    expect((await bookingsOf(asha.id, groupId))[0]).toMatchObject({ status: 'CONFIRMED' });
    expect((await confirm(asha, groupId, 2, 'Asha Rawat')).statusCode).toBe(200);
  });
});
