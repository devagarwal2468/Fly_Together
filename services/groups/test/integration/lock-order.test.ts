import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RespondToQuoteInput } from '@ft/contracts';
import type { Repositories, UnitOfWork } from '../../src/repositories/types';
import { createServices } from '../../src/services';
import { admin, createInput, joinInput, names, quoteInput, setupServices, user } from '../helpers';

/**
 * F11: PGlite runs on one connection, so a real lock race cannot be run here. Instead every
 * repository call made inside a transaction is recorded, and the order is checked: the group row
 * must be locked (FOR UPDATE) before the booking row is read.
 */
type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
let calls: string[];
let recorded: ReturnType<typeof createServices>;

function recording(uow: UnitOfWork): UnitOfWork {
  const wrap = (r: Repositories): Repositories =>
    Object.fromEntries(
      Object.entries(r).map(([repo, impl]) => [
        repo,
        new Proxy(impl as object, {
          get(target, prop, receiver) {
            const v = Reflect.get(target, prop, receiver) as unknown;
            if (typeof v !== 'function') return v;
            return (...args: unknown[]) => {
              calls.push(`${repo}.${String(prop)}`);
              return (v as (...a: unknown[]) => unknown).apply(target, args);
            };
          },
        }),
      ]),
    ) as unknown as Repositories;
  return {
    ...uow,
    read: uow.read,
    stats: uow.stats,
    transaction: (fn) => uow.transaction((r) => fn(wrap(r))),
  };
}

beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 3, defaultTargetSize: 8 } });
  calls = [];
  const { createDrizzleUnitOfWork } = await import('../../src/repositories/unit-of-work');
  recorded = createServices({
    uow: recording(createDrizzleUnitOfWork(t.db, t.clock.fn)),
    rules: t.rules,
    clock: t.clock.fn,
    payments: t.payments,
  });
});
afterEach(async () => t.close());

async function confirmedRequest() {
  const asha = user('Asha Rawat');
  const ops = admin();
  const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
  await t.services.membership.join(g.id, joinInput({ seats: 1 }), user('Ravi Kumar'));
  await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
  await t.services.quotes.addQuote(g.id, quoteInput(), ops);
  const b = await t.services.quotes.respond(
    g.id,
    RespondToQuoteInput.parse({
      decision: 'CONFIRM',
      passengers: names(2),
      namesMatchGovernmentId: true,
    }),
    asha,
  );
  calls = [];
  return { asha, ops, bookingId: b.id };
}

const isGroupLock = (c: string) => c.startsWith('groups.') && c.includes('ForUpdate');

function expectGroupLockedBeforeBookingRead() {
  const lock = calls.findIndex(isGroupLock);
  const read = calls.indexOf('bookings.findById');
  expect(lock, calls.join(' > ')).toBe(0);
  expect(read, calls.join(' > ')).toBeGreaterThan(lock);
  // Member writes come before booking writes (group → member → booking).
  const member = calls.indexOf('members.setDecision');
  const booking = calls.indexOf('bookings.setStatus');
  if (member >= 0) expect(member, calls.join(' > ')).toBeLessThan(booking);
}

describe('F11: lock order group → member → booking', () => {
  it('booking cancel locks the group before it reads the booking row', async () => {
    const { asha, bookingId } = await confirmedRequest();
    const out = await recorded.bookings.cancel(bookingId, asha);
    expect(out.status).toBe('CANCELLED');
    expectGroupLockedBeforeBookingRead();
  });

  it('admin booking update locks the group before it reads the booking row', async () => {
    const { ops, bookingId } = await confirmedRequest();
    const out = await recorded.bookings.adminUpdate(bookingId, 'BOOKED', ops);
    expect(out.status).toBe('BOOKED');
    expectGroupLockedBeforeBookingRead();
  });

  it('admin cancel of a confirmed request also follows the order', async () => {
    const { ops, bookingId } = await confirmedRequest();
    await recorded.bookings.adminUpdate(bookingId, 'CANCELLED', ops);
    expectGroupLockedBeforeBookingRead();
  });

  it('quote-response and leave write the member row before booking rows', async () => {
    const { asha } = await confirmedRequest();
    const [g] = await t.services.groups.myGroups(asha);
    await recorded.quotes.respond(g!.id, RespondToQuoteInput.parse({ decision: 'REJECT' }), asha);
    // F8d: the user lock comes first (user → group), so a consent withdrawal for the same user
    // cannot interleave with a confirmation.
    expect(calls.slice(0, 3), calls.join(' > ')).toEqual([
      'members.lockUser',
      'erasedUsers.isErased',
      'groups.findByIdForUpdate',
    ]);
    expect(calls.indexOf('members.setDecision'), calls.join(' > ')).toBeLessThan(
      calls.indexOf('bookings.replace'),
    );
    calls = [];
    await recorded.membership.leave(g!.id, asha);
    expect(calls[0]).toBe('groups.findByIdForUpdate');
    expect(calls.indexOf('members.markLeft'), calls.join(' > ')).toBeLessThan(
      calls.indexOf('bookings.cancelConfirmedForMember'),
    );
  });

  it('cancel of an unknown or foreign booking is still 404', async () => {
    const { bookingId } = await confirmedRequest();
    await expect(recorded.bookings.cancel(bookingId, user())).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(
      recorded.bookings.adminUpdate('00000000-0000-4000-8000-000000000000', 'BOOKED', admin()),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
