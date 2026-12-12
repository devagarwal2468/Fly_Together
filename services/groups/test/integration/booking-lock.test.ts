import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import { RespondToQuoteInput } from '@ft/contracts';
import * as schema from '../../src/db/schema';
import { admin, createInput, joinInput, names, quoteInput, setupServices, user } from '../helpers';

/** F5: once a request is BOOKED (or the group BOOKING_CONFIRMED) the member cannot undo it. */
type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 3, defaultTargetSize: 8 } });
});
afterEach(async () => t.close());

const errorOf = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  if (!(e instanceof AppError)) throw new Error(`expected AppError, got ${String(e)}`);
  return e;
};

const confirm = (n: number, base?: string) =>
  RespondToQuoteInput.parse({
    decision: 'CONFIRM',
    passengers: names(n, base),
    namesMatchGovernmentId: true,
  });
const reject = RespondToQuoteInput.parse({ decision: 'REJECT' });

/** Asha (2 seats) confirms the active quote and an admin marks her request BOOKED, group still open. */
async function bookedWhileGroupOpen() {
  const asha = user('Asha Rawat');
  const ravi = user('Ravi Kumar');
  const ops = admin();
  const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
  await t.services.membership.join(g.id, joinInput({ seats: 1 }), ravi);
  await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
  await t.services.quotes.addQuote(g.id, quoteInput(), ops);
  const b = await t.services.quotes.respond(g.id, confirm(2), asha);
  await t.services.bookings.adminUpdate(b.id, 'BOOKED', ops);
  return { g, asha, ravi, ops, bookingId: b.id };
}

const bookingRow = async (id: string) =>
  (await t.db.select().from(schema.bookingRequests).where(eq(schema.bookingRequests.id, id)))[0]!;

describe('F5: a BOOKED request is locked', () => {
  it('refuses REJECT with 422 BOOKING_LOCKED and leaves the request untouched', async () => {
    const { g, asha, bookingId } = await bookedWhileGroupOpen();
    const before = await bookingRow(bookingId);
    expect(await errorOf(t.services.quotes.respond(g.id, reject, asha))).toMatchObject({
      statusCode: 422,
      reason: 'BOOKING_LOCKED',
    });
    expect(await bookingRow(bookingId)).toEqual(before);
  });

  it('refuses CONFIRM, so passenger names cannot be rewritten', async () => {
    const { g, asha, bookingId } = await bookedWhileGroupOpen();
    const e = await errorOf(t.services.quotes.respond(g.id, confirm(2, 'Someone Else'), asha));
    expect(e).toMatchObject({ statusCode: 422, reason: 'BOOKING_LOCKED' });
    const row = await bookingRow(bookingId);
    expect(row.status).toBe('BOOKED');
    expect(row.passengerNames).toEqual(['Asha Rawat', 'Asha Rawat B']);
  });

  it('refuses leave and keeps the seats and membership', async () => {
    const { g, asha, bookingId } = await bookedWhileGroupOpen();
    expect(await errorOf(t.services.membership.leave(g.id, asha))).toMatchObject({
      statusCode: 422,
      reason: 'BOOKING_LOCKED',
    });
    const detail = await t.services.groups.getGroup(g.id, asha);
    expect(detail.seatsTaken).toBe(3);
    expect(detail.myMembership).toMatchObject({ status: 'ACTIVE', seats: 2 });
    expect((await bookingRow(bookingId)).status).toBe('BOOKED');
  });

  it('refuses cancel with 422 BOOKING_LOCKED and the offline refund message', async () => {
    const { asha, bookingId } = await bookedWhileGroupOpen();
    const e = await errorOf(t.services.bookings.cancel(bookingId, asha));
    expect(e).toMatchObject({ statusCode: 422, reason: 'BOOKING_LOCKED' });
    expect(e.message).toMatch(/airline group-fare rules/);
    expect((await bookingRow(bookingId)).status).toBe('BOOKED');
  });
});

describe('F5: a BOOKING_CONFIRMED group is locked', () => {
  it('keeps a member whose request an admin already BOOKED when the group is confirmed', async () => {
    const s = await bookedWhileGroupOpen();
    await t.services.quotes.respond(s.g.id, reject, s.ravi);
    await t.services.admin.changeStatus(s.g.id, { status: 'PASSENGER_CONFIRMATION' }, s.ops);
    const done = await t.services.admin.changeStatus(
      s.g.id,
      { status: 'BOOKING_CONFIRMED' },
      s.ops,
    );
    expect(done).toMatchObject({ status: 'BOOKING_CONFIRMED', seatsTaken: 2, memberCount: 1 });
    const members = await t.db.select().from(schema.groupMembers);
    expect(members.find((m) => m.userId === s.asha.userId)!.status).toBe('ACTIVE');
    expect(members.find((m) => m.userId === s.ravi.userId)!.status).toBe('DROPPED');
  });

  async function confirmedGroup() {
    const s = await bookedWhileGroupOpen();
    await t.services.quotes.respond(s.g.id, reject, s.ravi);
    await t.services.admin.changeStatus(s.g.id, { status: 'PASSENGER_CONFIRMATION' }, s.ops);
    await t.services.admin.changeStatus(s.g.id, { status: 'BOOKING_CONFIRMED' }, s.ops);
    return s;
  }

  it('refuses quote-response (CONFIRM and REJECT), leave and cancel with BOOKING_LOCKED', async () => {
    const { g, asha, bookingId } = await confirmedGroup();
    const before = await bookingRow(bookingId);
    const attempts = [
      () => t.services.quotes.respond(g.id, confirm(2, 'Someone Else'), asha),
      () => t.services.quotes.respond(g.id, reject, asha),
      () => t.services.membership.leave(g.id, asha),
      () => t.services.bookings.cancel(bookingId, asha),
    ];
    for (const attempt of attempts) {
      expect(await errorOf(attempt())).toMatchObject({ statusCode: 422, reason: 'BOOKING_LOCKED' });
    }
    expect(await bookingRow(bookingId)).toEqual(before);
  });
});
