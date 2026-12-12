import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { signPayload } from '@ft/platform';
import { groupMembers } from '../../src/db/schema';
import { EVENT_SECRET, startHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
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

describe('user.erased (DPDP right to erasure)', () => {
  it('anonymises the member name and contact number in every group, keeping seat counts', async () => {
    const creator = await h.user('Kavya Menon');
    const res = await h.call(creator, 'POST', '/groups', {
      originCode: 'BLR',
      destinationCode: 'DEL',
      travelDate: '2027-10-26',
      seats: 2,
      maxAcceptableFare: 1_500_000,
      contactPhone: '9876543210',
      shareNameWithGroup: true,
    });
    expect(res.statusCode).toBe(201);
    const groupId = res.json().id as string;

    const body = erasedEvent(creator.id);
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

    const [m] = await h.db.select().from(groupMembers).where(eq(groupMembers.userId, creator.id));
    expect(m).toMatchObject({
      displayName: 'Deleted user',
      contactPhone: null,
      shareNameWithGroup: false,
    });
    const g = await h.call(undefined, 'GET', `/groups/${groupId}`);
    expect(g.json().seatsTaken).toBe(2);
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
