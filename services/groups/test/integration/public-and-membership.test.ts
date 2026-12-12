import { WITHOUT_SEAT_CAPS } from '../helpers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/db/schema';
import { createBody, startHarness, type Harness } from './harness';

let h: Harness;
beforeEach(async () => {
  h = await startHarness({ defaultMinGroupSize: 4, defaultTargetSize: 8, ...WITHOUT_SEAT_CAPS });
});
afterEach(async () => h.close());

describe('health', () => {
  it('reports ready when the database answers', async () => {
    const res = await h.call(undefined, 'GET', '/health/ready');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ready', service: 'groups' });
  });
});

describe('POST /groups', () => {
  it('requires a signed-in user', async () => {
    const res = await h.call(undefined, 'POST', '/groups', createBody());
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('creates the group with the creator as first member (display name from the token)', async () => {
    const asha = await h.user('Asha Rawat');
    const res = await h.call(asha, 'POST', '/groups', createBody({ originCode: 'Bangalore' }));
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      title: 'Bengaluru → Delhi',
      originCode: 'BLR',
      seatsTaken: 2,
      memberCount: 1,
      status: 'GATHERING',
      myMembership: { seats: 2, status: 'ACTIVE' },
    });
    const [m] = await h.db.select().from(schema.groupMembers);
    expect(m).toMatchObject({ userId: asha.id, displayName: 'Asha Rawat' });
  });

  it('returns the validation envelope for bad input', async () => {
    const res = await h.call(
      await h.user(),
      'POST',
      '/groups',
      createBody({ originCode: 'Atlantis', seats: 12, travelDate: '2027-02-30' }),
    );
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'originCode',
      'seats',
      'travelDate',
    ]);
    expect(body.error.requestId).toBeDefined();
  });

  it('rejects a travel date in the past', async () => {
    const res = await h.call(
      await h.user(),
      'POST',
      '/groups',
      createBody({ travelDate: '2026-12-01' }),
    );
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({
      code: 'BUSINESS_RULE',
      reason: 'TRAVEL_DATE_IN_PAST',
    });
  });

  it('rejects dates too close to departure', async () => {
    const res = await h.call(
      await h.user(),
      'POST',
      '/groups',
      createBody({ travelDate: '2027-01-02' }),
    );
    expect(res.json().error.reason).toBe('TRAVEL_TOO_SOON');
  });

  it('converges travellers: 409 MATCHING_GROUP_EXISTS with the group ids, and no force option', async () => {
    const first = (await h.call(await h.user(), 'POST', '/groups', createBody())).json();
    const ravi = await h.user('Ravi Kumar');
    for (const url of ['/groups', '/groups?force=true']) {
      const res = await h.call(ravi, 'POST', url, createBody({ seats: 1 }));
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toMatchObject({
        code: 'CONFLICT',
        reason: 'MATCHING_GROUP_EXISTS',
        details: { groupIds: [first.id] },
      });
    }
    expect(await h.db.select().from(schema.travelGroups)).toHaveLength(1);
  });
});

describe('public reads', () => {
  it("a second user searching the same route and date finds the creator's group", async () => {
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody())).json();
    const ravi = await h.user('Ravi Kumar');
    const res = await h.call(ravi, 'GET', '/groups/search?from=Bangalore&to=DEL&date=2027-03-10');
    expect(res.statusCode).toBe(200);
    expect(res.json().groups).toEqual([
      expect.objectContaining({ id: g.id, seatsTaken: 2, myMembership: null }),
    ]);
    const anon = await h.call(undefined, 'GET', '/groups/search?from=BLR&to=DEL&date=2027-03-10');
    expect(anon.json().groups[0]).not.toHaveProperty('myMembership');
    const other = await h.call(undefined, 'GET', '/groups/search?from=BLR&to=DEL&date=2027-03-12');
    expect(other.json().groups).toEqual([]);
  });

  it('validates search parameters', async () => {
    const res = await h.call(undefined, 'GET', '/groups/search?from=BLR&date=tomorrow');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });

  it('serves featured groups with a default and maximum limit', async () => {
    for (const dest of ['BOM', 'MAA', 'HYD', 'CCU', 'PNQ', 'GOI', 'COK']) {
      await h.call(await h.user(), 'POST', '/groups', createBody({ destinationCode: dest }));
    }
    expect((await h.call(undefined, 'GET', '/groups/featured')).json().groups).toHaveLength(6);
    expect((await h.call(undefined, 'GET', '/groups/featured?limit=2')).json().groups).toHaveLength(
      2,
    );
    expect((await h.call(undefined, 'GET', '/groups/featured?limit=100')).statusCode).toBe(400);
  });

  it('GET /groups/:id: 404 for unknown ids, 400 for malformed ids, membership when signed in', async () => {
    const asha = await h.user();
    const g = (await h.call(asha, 'POST', '/groups', createBody())).json();
    expect(
      (await h.call(undefined, 'GET', '/groups/00000000-0000-4000-8000-000000000000')).statusCode,
    ).toBe(404);
    expect((await h.call(undefined, 'GET', '/groups/not-a-uuid')).statusCode).toBe(400);
    const mine = (await h.call(asha, 'GET', `/groups/${g.id}`)).json();
    expect(mine).toMatchObject({
      myMembership: { seats: 2 },
      activeQuote: null,
      fareEstimate: null,
    });
    const anon = (await h.call(undefined, 'GET', `/groups/${g.id}`)).json();
    expect(anon).not.toHaveProperty('myMembership');
  });

  it('members: count only for outsiders, opted-in short names for members, never phones', async () => {
    const asha = await h.user('Asha Rawat');
    const g = (
      await h.call(asha, 'POST', '/groups', createBody({ shareNameWithGroup: true }))
    ).json();
    const outsider = await h.user('Stranger Danger');
    expect((await h.call(outsider, 'GET', `/groups/${g.id}/members`)).json()).toEqual({ count: 1 });
    expect((await h.call(undefined, 'GET', `/groups/${g.id}/members`)).json()).toEqual({
      count: 1,
    });
    const res = await h.call(asha, 'GET', `/groups/${g.id}/members`);
    expect(res.json()).toEqual({
      count: 1,
      members: [{ displayName: 'Asha R.', seats: 2, joinedAt: expect.any(String) }],
    });
    expect(res.body).not.toContain('9876543210');
    const asAdmin = await h.call(await h.admin(), 'GET', `/groups/${g.id}/members`);
    expect(asAdmin.json().members).toHaveLength(1);
  });
});

describe('join and leave over HTTP', () => {
  it('joins, refuses duplicates (409) and moves the status automatically both ways', async () => {
    const asha = await h.user();
    const g = (await h.call(asha, 'POST', '/groups', createBody({ seats: 2 }))).json();
    const ravi = await h.user('Ravi Kumar');
    const joined = await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 2 });
    expect(joined.statusCode).toBe(200);
    expect(joined.json()).toMatchObject({ seatsTaken: 4, status: 'MIN_REACHED' });

    const dup = await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 1 });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.reason).toBe('ALREADY_MEMBER');

    const left = await h.call(ravi, 'POST', `/groups/${g.id}/leave`);
    expect(left.statusCode).toBe(200);
    expect(left.json()).toMatchObject({ seatsTaken: 2, status: 'GATHERING', myMembership: null });
  });

  it('refuses joins after the deadline and when full (422)', async () => {
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody({ seats: 7 }))).json();
    const full = await h.call(await h.user(), 'POST', `/groups/${g.id}/join`, { seats: 2 });
    expect(full.statusCode).toBe(422);
    expect(full.json().error.reason).toBe('GROUP_FULL');
    h.clock.now = new Date(Date.parse(g.bookingDeadline) + 60_000);
    const late = await h.call(await h.user(), 'POST', `/groups/${g.id}/join`, { seats: 1 });
    expect(late.statusCode).toBe(422);
    expect(late.json().error.reason).toBe('DEADLINE_PASSED');
  });

  it('leave refuses non-members', async () => {
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody())).json();
    const res = await h.call(await h.user(), 'POST', `/groups/${g.id}/leave`);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.reason).toBe('NOT_A_MEMBER');
  });

  it('GET /me/groups lists only my active memberships', async () => {
    const asha = await h.user();
    const g = (await h.call(asha, 'POST', '/groups', createBody())).json();
    await h.call(await h.user(), 'POST', '/groups', createBody({ destinationCode: 'BOM' }));
    const res = await h.call(asha, 'GET', '/me/groups');
    expect(res.json().groups.map((x: { id: string }) => x.id)).toEqual([g.id]);
    expect((await h.call(undefined, 'GET', '/me/groups')).statusCode).toBe(401);
  });
});

describe('idempotency', () => {
  it('replays a join with the same key and body without taking seats twice', async () => {
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody())).json();
    const ravi = await h.user('Ravi Kumar');
    const headers = { 'idempotency-key': 'join-7f3c' };
    const first = await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 2 }, headers);
    const again = await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 2 }, headers);
    expect(first.statusCode).toBe(200);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    expect(again.headers['idempotent-replayed']).toBe('true');
    const [row] = await h.db
      .select()
      .from(schema.travelGroups)
      .where(eq(schema.travelGroups.id, g.id));
    expect(row!.seatsTaken).toBe(4);

    const reused = await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 3 }, headers);
    expect(reused.statusCode).toBe(422);
    expect(reused.json().error.reason).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('replays group creation instead of reporting a matching-group conflict', async () => {
    const asha = await h.user();
    const headers = { 'idempotency-key': 'create-1' };
    const first = await h.call(asha, 'POST', '/groups', createBody(), headers);
    const again = await h.call(asha, 'POST', '/groups', createBody(), headers);
    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(201);
    expect(again.json().id).toBe(first.json().id);
    expect(await h.db.select().from(schema.travelGroups)).toHaveLength(1);
  });

  it('does not store failures, so a retry with the same key can succeed', async () => {
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody({ seats: 7 }))).json();
    const ravi = await h.user();
    const headers = { 'idempotency-key': 'retry-1' };
    expect(
      (await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 2 }, headers)).statusCode,
    ).toBe(422);
    expect(
      (await h.call(ravi, 'POST', `/groups/${g.id}/join`, { seats: 1 }, headers)).statusCode,
    ).toBe(200);
  });

  it('rejects malformed keys', async () => {
    const res = await h.call(await h.user(), 'POST', '/groups', createBody(), {
      'idempotency-key': 'has spaces',
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('concurrency', () => {
  it('20 parallel single-seat joins for 5 free seats: exactly 5 succeed, never overbooked', async () => {
    const creator = await h.user();
    // Target 8, creator holds 3 → 5 free seats.
    const g = (await h.call(creator, 'POST', '/groups', createBody({ seats: 3 }))).json();
    const users = await Promise.all(Array.from({ length: 20 }, (_, i) => h.user(`Traveller ${i}`)));
    const results = await Promise.all(
      users.map((u) => h.call(u, 'POST', `/groups/${g.id}/join`, { seats: 1 })),
    );
    const codes = results.map((r) => r.statusCode);
    expect(codes.filter((c) => c === 200)).toHaveLength(5);
    expect(codes.filter((c) => c !== 200).every((c) => c === 422)).toBe(true);
    expect(
      results
        .filter((r) => r.statusCode === 422)
        .every((r) => r.json().error.reason === 'GROUP_FULL'),
    ).toBe(true);
    const [row] = await h.db
      .select()
      .from(schema.travelGroups)
      .where(eq(schema.travelGroups.id, g.id));
    expect(row!.seatsTaken).toBe(row!.targetSize);
    expect(row!.memberCount).toBe(6);
    const active = await h.db
      .select()
      .from(schema.groupMembers)
      .where(eq(schema.groupMembers.groupId, g.id));
    expect(active.reduce((s, m) => s + m.seats, 0)).toBe(8);
  });
});
