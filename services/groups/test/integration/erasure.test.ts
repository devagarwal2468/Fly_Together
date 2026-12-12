import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { signPayload } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { bookingRequests, groupMembers } from '../../src/db/schema';
import {
  confirmBody,
  createBody,
  EVENT_SECRET,
  quoteBody,
  startHarness,
  type Harness,
  type TestUser,
} from './harness';

let h: Harness;
beforeAll(async () => {
  h = await startHarness({ defaultMinGroupSize: 3, defaultTargetSize: 12 });
});
afterAll(async () => h.close());

function erasedEvent(userId: string) {
  return JSON.stringify({
    id: randomUUID(),
    type: 'user.erased',
    occurredAt: new Date().toISOString(),
    source: 'identity',
    payload: { userId, recipientUserIds: [] },
  });
}

async function erase(userId: string) {
  const body = erasedEvent(userId);
  const ev = await h.app.inject({
    method: 'POST',
    url: '/internal/events',
    headers: {
      'content-type': 'application/json',
      'x-ft-signature': signPayload(EVENT_SECRET, body),
    },
    payload: body,
  });
  expect(ev.statusCode).toBe(200);
}

let route = 0;
const DESTS = ['DEL', 'BOM', 'MAA', 'CCU', 'GOI', 'HYD', 'PAT', 'LKO'];
/** A fresh route per test so groups never collide. */
const newGroupBody = (o: Record<string, unknown> = {}) =>
  createBody({ destinationCode: DESTS[route++ % DESTS.length], ...o });

async function memberRows(userId: string) {
  return h.db.select().from(groupMembers).where(eq(groupMembers.userId, userId));
}

const outbox = async () => h.db.select().from(schema.outboxEvents);
const mentions = (rows: Awaited<ReturnType<typeof outbox>>, userId: string) =>
  rows.filter((e) => JSON.stringify(e.payload).includes(userId));

describe('user.erased (DPDP right to erasure)', () => {
  it('anonymises the member, marks the membership LEFT and frees the seats', async () => {
    const creator = await h.user('Kavya Menon');
    const res = await h.call(
      creator,
      'POST',
      '/groups',
      newGroupBody({ seats: 2, shareNameWithGroup: true }),
    );
    expect(res.statusCode).toBe(201);
    const groupId = res.json().id as string;
    const other = await h.user('Ravi Kumar');
    await h.call(other, 'POST', `/groups/${groupId}/join`, { seats: 1 });
    expect((await h.call(undefined, 'GET', `/groups/${groupId}`)).json()).toMatchObject({
      seatsTaken: 3,
      status: 'MIN_REACHED',
    });

    await erase(creator.id);

    const [m] = await memberRows(creator.id);
    expect(m).toMatchObject({
      displayName: 'Deleted user',
      contactPhone: null,
      shareNameWithGroup: false,
      maxAcceptableFare: null,
      status: 'LEFT',
    });
    // Same seat accounting and automatic status rule as leave.
    expect((await h.call(undefined, 'GET', `/groups/${groupId}`)).json()).toMatchObject({
      seatsTaken: 1,
      memberCount: 1,
      status: 'GATHERING',
    });
    const [erased] = await h.db
      .select()
      .from(schema.erasedUsers)
      .where(eq(schema.erasedUsers.userId, creator.id));
    expect(erased?.erasedAt).toBeInstanceOf(Date);
  });

  it('cancels unbooked requests and drops their names, but keeps a BOOKED request with its names', async () => {
    const asha = await h.user('Asha Rawat');
    const ravi = await h.user('Ravi Kumar');
    const ops = await h.admin();
    const g = (await h.call(asha, 'POST', '/groups', newGroupBody({ seats: 2 }))).json();
    await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 1 });
    await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, { status: 'REQUESTING_QUOTES' });
    await h.call(ops, 'POST', `/admin/groups/${g.id}/quotes`, quoteBody());
    const booked = (
      await h.call(asha, 'POST', `/groups/${g.id}/quote-response`, confirmBody(2))
    ).json();
    await h.call(ops, 'PATCH', `/admin/bookings/${booked.id}`, { status: 'BOOKED' });
    const open = (
      await h.call(ravi, 'POST', `/groups/${g.id}/quote-response`, confirmBody(1, 'Ravi Kumar'))
    ).json();

    await erase(asha.id);
    await erase(ravi.id);

    const rows = await h.db.select().from(bookingRequests).where(eq(bookingRequests.groupId, g.id));
    expect(rows.find((r) => r.id === booked.id)).toMatchObject({
      status: 'BOOKED',
      passengerNames: ['Asha Rawat', 'Asha Rawat B'],
    });
    expect(rows.find((r) => r.id === open.id)).toMatchObject({
      status: 'CANCELLED',
      passengerNames: null,
    });
    expect((await memberRows(ravi.id))[0]!.status).toBe('LEFT');
    // A BOOKED passenger's seats are with the airline: erasure anonymises the membership but must
    // not release them, or the group could resell seats that are already ticketed. The rule is
    // the same as leave: erasure releases only what the user could have released themselves.
    expect((await memberRows(asha.id))[0]).toMatchObject({
      status: 'ACTIVE',
      displayName: 'Deleted user',
      contactPhone: null,
    });
    expect((await h.call(undefined, 'GET', `/groups/${g.id}`)).json()).toMatchObject({
      seatsTaken: 2,
    });
    // ...and the kept membership never makes the erased user an event recipient again.
    const before = mentions(await outbox(), asha.id).length;
    const moved = await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, {
      status: 'PASSENGER_CONFIRMATION',
    });
    expect(moved.statusCode).toBe(200);
    expect(mentions(await outbox(), asha.id)).toHaveLength(before);
  });

  it('a still-valid token is refused with 401 after erasure, and no name is written', async () => {
    const creator = await h.user('Kavya Menon');
    const g = (await h.call(creator, 'POST', '/groups', newGroupBody({ seats: 1 }))).json();
    const meera = await h.user('Meera Erased-Surname');
    await erase(meera.id);

    const join = await h.call(meera, 'POST', `/groups/${g.id}/join`, {
      seats: 1,
      contactPhone: '9876501234',
      shareNameWithGroup: true,
    });
    expect(join.statusCode).toBe(401);
    expect(await memberRows(meera.id)).toEqual([]);
    expect(JSON.stringify(await h.db.select().from(groupMembers))).not.toContain('Erased-Surname');

    // Every authenticated route refuses the erased id, including public ones with a token.
    const create = await h.call(meera, 'POST', '/groups', newGroupBody({ seats: 1 }));
    expect(create.statusCode).toBe(401);
    expect((await h.call(meera, 'GET', '/me/groups')).statusCode).toBe(401);
    expect((await h.call(meera, 'GET', `/groups/${g.id}`)).statusCode).toBe(401);
    // Anonymous access is unchanged.
    expect((await h.call(undefined, 'GET', `/groups/${g.id}`)).statusCode).toBe(200);
  });

  it('erased admins are refused on admin routes too', async () => {
    const ops = await h.admin('Erased Admin');
    await erase(ops.id);
    expect((await h.call(ops, 'GET', '/admin/groups')).statusCode).toBe(401);
  });

  it('no new events name the erased user as a recipient', async () => {
    const asha = await h.user('Asha Rawat');
    const ravi = await h.user('Ravi Kumar');
    const tara: TestUser = await h.user('Tara Singh');
    const ops = await h.admin();
    const g = (await h.call(asha, 'POST', '/groups', newGroupBody({ seats: 2 }))).json();
    await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 1 });
    await h.call(tara, 'POST', `/groups/${g.id}/join`, { seats: 1 });
    const before = (await outbox()).length;

    await erase(ravi.id);
    await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, { status: 'REQUESTING_QUOTES' });
    await h.call(ops, 'POST', `/admin/groups/${g.id}/quotes`, quoteBody());

    const fresh = (await outbox()).slice(before);
    expect(fresh.map((e) => e.type)).toEqual(
      expect.arrayContaining(['group.status_changed', 'group.quote_added']),
    );
    expect(mentions(fresh, ravi.id)).toEqual([]);
    for (const e of fresh) {
      expect((e.payload as { recipientUserIds: string[] }).recipientUserIds).not.toContain(ravi.id);
    }
  });

  it('rejects unsigned events', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: { 'content-type': 'application/json' },
      payload: erasedEvent(randomUUID()),
    });
    expect(res.statusCode).toBe(401);
  });
});
