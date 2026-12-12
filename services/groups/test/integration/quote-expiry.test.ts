import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import { RespondToQuoteInput } from '@ft/contracts';
import * as schema from '../../src/db/schema';
import { admin, createInput, joinInput, names, quoteInput, setupServices, user } from '../helpers';

/** Docs inconsistency (14): quotes past valid_until are marked EXPIRED when read. */
type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 3, defaultTargetSize: 12 } });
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

const confirm = RespondToQuoteInput.parse({
  decision: 'CONFIRM',
  passengers: names(2),
  namesMatchGovernmentId: true,
});

/** validUntil 2027-02-01T18:29Z; NOW is 2027-01-01. */
async function quoted() {
  const asha = user('Asha Rawat');
  const ops = admin();
  const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
  await t.services.membership.join(g.id, joinInput(), user());
  await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
  const q = await t.services.quotes.addQuote(g.id, quoteInput(), ops);
  return { g, asha, ops, quoteId: q.id };
}

const quoteStatus = async (id: string) =>
  (await t.db.select().from(schema.airlineQuotes).where(eq(schema.airlineQuotes.id, id)))[0]!
    .status;

const AFTER_EXPIRY = new Date('2027-02-02T00:00:00Z');

describe('lazy quote expiry', () => {
  it('reading a group past valid_until marks its quote EXPIRED and shows no active quote', async () => {
    const { g, quoteId } = await quoted();
    expect((await t.services.groups.getGroup(g.id, undefined)).activeQuote?.id).toBe(quoteId);
    t.clock.now = AFTER_EXPIRY;
    const detail = await t.services.groups.getGroup(g.id, undefined);
    expect(detail.activeQuote).toBeNull();
    expect(detail.fareBasis).not.toBe('QUOTE');
    expect(await quoteStatus(quoteId)).toBe('EXPIRED');
  });

  it('lists expire quotes too', async () => {
    const { quoteId } = await quoted();
    t.clock.now = AFTER_EXPIRY;
    await t.services.admin.listGroups({ limit: 20 });
    expect(await quoteStatus(quoteId)).toBe('EXPIRED');
  });

  it('a response to an expired quote is 422 QUOTE_EXPIRED, also after a read already expired it', async () => {
    const { g, asha } = await quoted();
    t.clock.now = AFTER_EXPIRY;
    await t.services.groups.getGroup(g.id, undefined);
    for (const input of [confirm, RespondToQuoteInput.parse({ decision: 'REJECT' })]) {
      expect(await errorOf(t.services.quotes.respond(g.id, input, asha))).toMatchObject({
        statusCode: 422,
        reason: 'QUOTE_EXPIRED',
      });
    }
    expect(await t.db.select().from(schema.bookingRequests)).toHaveLength(0);
  });

  it('booking cannot be confirmed on an expired quote (422 QUOTE_EXPIRED); a new quote works', async () => {
    const { g, asha, ops } = await quoted();
    await t.services.quotes.respond(g.id, confirm, asha);
    await t.services.admin.changeStatus(g.id, { status: 'PASSENGER_CONFIRMATION' }, ops);
    t.clock.now = AFTER_EXPIRY;
    expect(
      await errorOf(t.services.admin.changeStatus(g.id, { status: 'BOOKING_CONFIRMED' }, ops)),
    ).toMatchObject({ statusCode: 422, reason: 'QUOTE_EXPIRED' });
    const fresh = await t.services.quotes.addQuote(
      g.id,
      quoteInput({ validUntil: '2027-02-10T18:29:00.000Z' }),
      ops,
    );
    expect(fresh.status).toBe('ACTIVE');
    expect((await t.services.groups.getGroup(g.id, undefined)).activeQuote?.id).toBe(fresh.id);
  });
});
