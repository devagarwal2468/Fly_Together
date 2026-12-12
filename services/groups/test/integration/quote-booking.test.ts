import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import { RespondToQuoteInput } from '@ft/contracts';
import * as schema from '../../src/db/schema';
import {
  admin,
  createInput,
  joinInput,
  names,
  quoteInput,
  setupServices,
  user,
  WITHOUT_SEAT_CAPS,
} from '../helpers';

type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({
    rules: { defaultMinGroupSize: 3, defaultTargetSize: 8, ...WITHOUT_SEAT_CAPS },
  });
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

const confirm = (n: number) =>
  RespondToQuoteInput.parse({
    decision: 'CONFIRM',
    passengers: names(n),
    namesMatchGovernmentId: true,
  });
const reject = RespondToQuoteInput.parse({ decision: 'REJECT' });

/** Asha (2 seats) + Ravi (1 seat): MIN_REACHED, then admin moves to REQUESTING_QUOTES. */
async function groupRequestingQuotes() {
  const asha = user('Asha Rawat');
  const ravi = user('Ravi Kumar');
  const ops = admin();
  const g = await t.services.groups.createGroup(
    createInput({ seats: 2, referenceIndividualFare: 600_000 }),
    asha,
  );
  t.clock.advance(1000);
  await t.services.membership.join(g.id, joinInput({ seats: 1 }), ravi);
  await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
  return { g, asha, ravi, ops };
}

async function groupWithQuote() {
  const s = await groupRequestingQuotes();
  const quote = await t.services.quotes.addQuote(
    s.g.id,
    quoteInput({
      baseFarePerSeat: 380_000,
      taxesAndFeesPerSeat: 70_000,
      depositPercentBps: 2_500,
      nameSubmissionDeadline: '2027-02-20T18:29:00.000Z',
      flightNumber: '6E 2134',
      bestIndividualFareAtQuote: 610_000,
      bestIndividualFareObservedAt: '2027-01-01T06:00:00.000Z',
    }),
    s.ops,
  );
  return { ...s, quote };
}

describe('addQuote', () => {
  it('stores itemised terms, moves REQUESTING_QUOTES → QUOTE_RECEIVED and notifies members', async () => {
    const { g, quote, asha, ravi } = await groupWithQuote();
    expect(quote).toMatchObject({
      status: 'ACTIVE',
      farePerSeat: 450_000,
      baseFarePerSeat: 380_000,
      taxesAndFeesPerSeat: 70_000,
      depositPercentBps: 2_500,
      flightNumber: '6E 2134',
      bestIndividualFareAtQuote: 610_000,
      balanceDueAt: null,
      cancellationTerms: null,
    });
    const detail = await t.services.groups.getGroup(g.id, asha);
    expect(detail.status).toBe('QUOTE_RECEIVED');
    expect(detail.activeQuote).toMatchObject({
      id: quote.id,
      depositPercentBps: 2_500,
      nameSubmissionDeadline: '2027-02-20T18:29:00.000Z',
    });
    expect(detail.fareBasis).toBe('QUOTE');
    expect(detail.fareEstimate).toMatchObject({ seats: 2, groupFareTotal: 900_000 });
    const events = await t.db.select().from(schema.outboxEvents);
    const added = events.find((e) => e.type === 'group.quote_added')!;
    expect(added.payload).toMatchObject({
      quoteId: quote.id,
      airline: 'IndiGo',
      farePerSeat: 450_000,
      recipientUserIds: [asha.userId, ravi.userId],
    });
  });

  it('is refused before quotes are requested and for already-expired quotes', async () => {
    const g = await t.services.groups.createGroup(createInput({ destinationCode: 'BOM' }), user());
    expect(await errorOf(t.services.quotes.addQuote(g.id, quoteInput(), admin()))).toMatchObject({
      statusCode: 422,
      reason: 'QUOTE_NOT_ALLOWED',
    });
    const s = await groupRequestingQuotes();
    expect(
      await errorOf(
        t.services.quotes.addQuote(
          s.g.id,
          quoteInput({ validUntil: '2026-12-31T00:00:00.000Z' }),
          s.ops,
        ),
      ),
    ).toMatchObject({ statusCode: 422, reason: 'QUOTE_ALREADY_EXPIRED' });
  });

  it('replacing a quote supersedes it, resets decisions and cancels open confirmations', async () => {
    const { g, quote, asha, ravi, ops } = await groupWithQuote();
    const booking = await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.quotes.respond(g.id, reject, ravi);
    const replacement = await t.services.quotes.addQuote(
      g.id,
      quoteInput({ airline: 'Air India', farePerSeat: 430_000 }),
      ops,
    );
    const quotes = await t.db.select().from(schema.airlineQuotes);
    expect(Object.fromEntries(quotes.map((q) => [q.id, q.status]))).toEqual({
      [quote.id]: 'SUPERSEDED',
      [replacement.id]: 'ACTIVE',
    });
    const [old] = await t.db
      .select()
      .from(schema.bookingRequests)
      .where(eq(schema.bookingRequests.id, booking.id));
    expect(old!.status).toBe('CANCELLED');
    const members = await t.db.select().from(schema.groupMembers);
    expect(members.map((m) => m.quoteDecision)).toEqual([null, null]);
    expect((await t.services.groups.getGroup(g.id, asha)).status).toBe('QUOTE_RECEIVED');
  });
});

describe('respond to quote', () => {
  it('CONFIRM snapshots the fare, records a simulated commitment and stores ID names', async () => {
    const { g, quote, asha } = await groupWithQuote();
    const b = await t.services.quotes.respond(
      g.id,
      RespondToQuoteInput.parse({
        decision: 'CONFIRM',
        passengers: [{ fullName: 'Asha Rawat' }, { fullName: 'Meera Rawat' }],
        namesMatchGovernmentId: true,
      }),
      asha,
    );
    expect(b).toMatchObject({
      quoteId: quote.id,
      seats: 2,
      status: 'CONFIRMED',
      paymentStatus: 'SIMULATED',
      farePerSeat: 450_000,
      groupFareTotal: 900_000,
      platformFeeTotal: 39_800,
      feeTax: 0,
      totalPayable: 939_800,
      individualFareTotal: 1_200_000,
      estimatedSaving: 260_200,
    });
    expect(b).not.toHaveProperty('passengerNames');
    const [row] = await t.db.select().from(schema.bookingRequests);
    expect(row!.passengerNames).toEqual(['Asha Rawat', 'Meera Rawat']);
    expect(row!.paymentReference).toMatch(/^SIM-/);
    expect(t.payments.commitments.get(row!.paymentReference!)).toMatchObject({
      amountPaise: 939_800,
      userId: asha.userId,
    });
    const member = (await t.services.groups.getGroup(g.id, asha)).myMembership;
    expect(member?.quoteDecision).toBe('CONFIRM');
    const events = await t.db.select().from(schema.outboxEvents);
    expect(events.find((e) => e.type === 'group.quote_responded')!.payload).toMatchObject({
      quoteId: quote.id,
      userId: asha.userId,
      decision: 'CONFIRM',
    });
  });

  it('applies the configured fee tax', async () => {
    await t.close();
    t = await setupServices({
      rules: { defaultMinGroupSize: 3, defaultTargetSize: 8, feeTaxBps: 1_800 },
    });
    const { g, asha } = await groupWithQuote();
    const b = await t.services.quotes.respond(g.id, confirm(2), asha);
    expect(b).toMatchObject({ platformFeeTotal: 39_800, feeTax: 7_164, totalPayable: 946_964 });
  });

  it('leaves saving fields empty when no individual fare is known (never invented)', async () => {
    const asha = user();
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 3 }), asha);
    await t.services.admin
      .changeStatus(g.id, { status: 'MIN_REACHED' }, ops)
      .catch(() => undefined);
    await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
    await t.services.quotes.addQuote(g.id, quoteInput(), ops);
    const b = await t.services.quotes.respond(g.id, confirm(3), asha);
    expect(b).toMatchObject({
      individualFareTotal: null,
      estimatedSaving: null,
      totalPayable: 1_409_700,
    });
  });

  it('needs exactly one ID name per seat', async () => {
    const { g, asha } = await groupWithQuote();
    expect(await errorOf(t.services.quotes.respond(g.id, confirm(1), asha))).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
    });
  });

  it('REJECT records a declined request with no names and no commitment', async () => {
    const { g, ravi } = await groupWithQuote();
    const b = await t.services.quotes.respond(g.id, reject, ravi);
    expect(b).toMatchObject({ status: 'DECLINED', paymentStatus: 'NONE' });
    const [row] = await t.db.select().from(schema.bookingRequests);
    expect(row!.passengerNames).toBeNull();
    expect(t.payments.commitments.size).toBe(0);
  });

  it('changing my mind updates the same booking request', async () => {
    const { g, asha } = await groupWithQuote();
    const first = await t.services.quotes.respond(g.id, confirm(2), asha);
    const second = await t.services.quotes.respond(g.id, reject, asha);
    expect(second.id).toBe(first.id);
    expect(second.status).toBe('DECLINED');
    expect(await t.db.select().from(schema.bookingRequests)).toHaveLength(1);
    const ref = [...t.payments.commitments.values()][0]!;
    expect(ref.released).toBe(true);
  });

  it('only active members may respond, only while a valid quote is open', async () => {
    const { g, asha } = await groupWithQuote();
    expect(await errorOf(t.services.quotes.respond(g.id, reject, user()))).toMatchObject({
      statusCode: 403,
    });
    t.clock.now = new Date('2027-02-02T00:00:00Z');
    expect(await errorOf(t.services.quotes.respond(g.id, reject, asha))).toMatchObject({
      statusCode: 422,
      reason: 'QUOTE_EXPIRED',
    });
    const s = await groupRequestingQuotes();
    expect(await errorOf(t.services.quotes.respond(s.g.id, reject, s.asha))).toMatchObject({
      statusCode: 422,
      reason: 'QUOTE_RESPONSE_CLOSED',
    });
  });

  it('locks names once the booking is confirmed', async () => {
    const { g, asha, ops } = await groupWithQuote();
    await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.admin.changeStatus(g.id, { status: 'PASSENGER_CONFIRMATION' }, ops);
    await t.services.admin.changeStatus(g.id, { status: 'BOOKING_CONFIRMED' }, ops);
    expect(await errorOf(t.services.quotes.respond(g.id, confirm(2), asha))).toMatchObject({
      statusCode: 422,
      reason: 'BOOKING_LOCKED',
    });
  });
});

describe('bookings', () => {
  it('lists my booking requests with a group summary', async () => {
    const { g, asha, ravi } = await groupWithQuote();
    await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.quotes.respond(g.id, reject, ravi);
    const mine = await t.services.bookings.mine(asha);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      status: 'CONFIRMED',
      group: { originCode: 'BLR', destinationCode: 'DEL', travelDate: '2027-03-10' },
    });
  });

  it('owner can cancel before booking; others get 404', async () => {
    const { g, asha, ravi } = await groupWithQuote();
    const b = await t.services.quotes.respond(g.id, confirm(2), asha);
    expect((await errorOf(t.services.bookings.cancel(b.id, ravi))).statusCode).toBe(404);
    const cancelled = await t.services.bookings.cancel(b.id, asha);
    expect(cancelled.status).toBe('CANCELLED');
    expect((await t.services.groups.getGroup(g.id, asha)).myMembership?.quoteDecision).toBeNull();
    expect([...t.payments.commitments.values()][0]!.released).toBe(true);
    // Cancelling again is harmless.
    expect((await t.services.bookings.cancel(b.id, asha)).status).toBe('CANCELLED');
  });

  it('after the booking is confirmed, refunds follow airline rules offline', async () => {
    const { g, asha, ops } = await groupWithQuote();
    const b = await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.admin.changeStatus(g.id, { status: 'PASSENGER_CONFIRMATION' }, ops);
    await t.services.admin.changeStatus(g.id, { status: 'BOOKING_CONFIRMED' }, ops);
    const e = await errorOf(t.services.bookings.cancel(b.id, asha));
    expect(e).toMatchObject({ statusCode: 422, reason: 'BOOKING_LOCKED' });
    expect(e.message).toMatch(/airline group-fare rules/);
    expect(e.message).toMatch(/support/);
  });

  it('leaving the group cancels my confirmed request', async () => {
    const { g, asha } = await groupWithQuote();
    const b = await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.membership.leave(g.id, asha);
    const [row] = await t.db
      .select()
      .from(schema.bookingRequests)
      .where(eq(schema.bookingRequests.id, b.id));
    expect(row!.status).toBe('CANCELLED');
  });

  it('admins see passenger names on bookings and can move them along allowed transitions', async () => {
    const { g, asha, ravi, ops } = await groupWithQuote();
    const b = await t.services.quotes.respond(g.id, confirm(2), asha);
    await t.services.quotes.respond(g.id, reject, ravi);
    const list = await t.services.bookings.adminList({ groupId: g.id, limit: 50 });
    expect(list).toHaveLength(2);
    expect(list.find((x) => x.id === b.id)!.passengerNames).toEqual(['Asha Rawat', 'Asha Rawat B']);
    expect(await t.services.bookings.adminList({ status: 'DECLINED', limit: 50 })).toHaveLength(1);
    const booked = await t.services.bookings.adminUpdate(b.id, 'BOOKED', ops);
    expect(booked.status).toBe('BOOKED');
    expect(await errorOf(t.services.bookings.adminUpdate(b.id, 'CONFIRMED', ops))).toMatchObject({
      statusCode: 422,
      reason: 'INVALID_TRANSITION',
    });
    expect((await errorOf(t.services.bookings.adminUpdate(g.id, 'BOOKED', ops))).statusCode).toBe(
      404,
    );
  });
});
