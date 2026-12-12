import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../../src/db/schema';
import { confirmBody, createBody, quoteBody, startHarness, type Harness } from './harness';

/** Docs inconsistency (4): Idempotency-Key on admin quotes, leave and booking cancel. */
let h: Harness;
beforeEach(async () => {
  h = await startHarness({ defaultMinGroupSize: 2, defaultTargetSize: 12 });
});
afterEach(async () => h.close());

const key = (k: string) => ({ 'idempotency-key': k });

async function requestingQuotes() {
  const asha = await h.user('Asha Rawat');
  const ops = await h.admin();
  const g = (await h.call(asha, 'POST', '/groups', createBody({ seats: 2 }))).json();
  await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, { status: 'REQUESTING_QUOTES' });
  return { asha, ops, groupId: g.id as string };
}

describe('Idempotency-Key on more mutating routes', () => {
  it('POST /admin/groups/:id/quotes: a retried quote is replayed, not created twice', async () => {
    const { ops, groupId } = await requestingQuotes();
    const url = `/admin/groups/${groupId}/quotes`;
    const a = await h.call(ops, 'POST', url, quoteBody(), key('quote-1'));
    expect(a.statusCode).toBe(201);
    const b = await h.call(ops, 'POST', url, quoteBody(), key('quote-1'));
    expect(b.statusCode).toBe(201);
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(b.json().id).toBe(a.json().id);
    expect(await h.db.select().from(schema.airlineQuotes)).toHaveLength(1);
    const c = await h.call(ops, 'POST', url, quoteBody({ farePerSeat: 1 }), key('quote-1'));
    expect(c.json().error.reason).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('POST /groups/:id/leave: a retried leave is replayed instead of 422 NOT_A_MEMBER', async () => {
    const { groupId } = await requestingQuotes();
    const ravi = await h.user('Ravi Kumar');
    await h.call(ravi, 'POST', `/groups/${groupId}/join`, { seats: 1 });
    const a = await h.call(ravi, 'POST', `/groups/${groupId}/leave`, undefined, key('leave-1'));
    expect(a.statusCode).toBe(200);
    const b = await h.call(ravi, 'POST', `/groups/${groupId}/leave`, undefined, key('leave-1'));
    expect(b.statusCode).toBe(200);
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(b.json()).toEqual(a.json());
  });

  it('POST /bookings/:id/cancel: a retried cancel is replayed', async () => {
    const { asha, ops, groupId } = await requestingQuotes();
    await h.call(ops, 'POST', `/admin/groups/${groupId}/quotes`, quoteBody());
    const booking = (
      await h.call(asha, 'POST', `/groups/${groupId}/quote-response`, confirmBody(2))
    ).json();
    const url = `/bookings/${booking.id}/cancel`;
    const a = await h.call(asha, 'POST', url, undefined, key('cancel-1'));
    expect(a.json().status).toBe('CANCELLED');
    const b = await h.call(asha, 'POST', url, undefined, key('cancel-1'));
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(b.json()).toEqual(a.json());
  });
});
