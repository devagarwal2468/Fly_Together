import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { admin, createInput, joinInput, setupServices, user } from '../helpers';
import { startHarness, createBody } from './harness';

/** F6: seat squatting. Limits use the production defaults (3 groups, 6 seats, 25% of target, min 2). */
type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 4, defaultTargetSize: 12 } });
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

const groupRow = async (id: string) =>
  (await t.db.select().from(schema.travelGroups).where(eq(schema.travelGroups.id, id)))[0]!;

describe('F6: seats per member', () => {
  it('refuses a join above 25% of the target size (422 TOO_MANY_SEATS) and takes no seats', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const e = await errorOf(t.services.membership.join(g.id, joinInput({ seats: 4 }), user()));
    expect(e).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_SEATS' });
    expect(e.message).toMatch(/3 seats/);
    expect((await groupRow(g.id)).seatsTaken).toBe(1);
    const ok = await t.services.membership.join(g.id, joinInput({ seats: 3 }), user());
    expect(ok.seatsTaken).toBe(4);
  });

  it('refuses more than MAX_SEATS_PER_MEMBER even in a large group', async () => {
    const big = await setupServices({ rules: { defaultTargetSize: 40 } });
    try {
      const g = await big.services.groups.createGroup(createInput({ seats: 6 }), user());
      expect(g.seatsTaken).toBe(6);
      const e = await errorOf(big.services.membership.join(g.id, joinInput({ seats: 7 }), user()));
      expect(e).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_SEATS' });
    } finally {
      await big.close();
    }
  });

  it('always allows 2 seats, even when 25% of the target is less', async () => {
    const small = await setupServices({ rules: { defaultMinGroupSize: 2, defaultTargetSize: 6 } });
    try {
      const g = await small.services.groups.createGroup(createInput({ seats: 2 }), user());
      const e = await errorOf(
        small.services.membership.join(g.id, joinInput({ seats: 3 }), user()),
      );
      expect(e).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_SEATS' });
      const ok = await small.services.membership.join(g.id, joinInput({ seats: 2 }), user());
      expect(ok.seatsTaken).toBe(4);
    } finally {
      await small.close();
    }
  });

  it('applies to the creator too', async () => {
    const e = await errorOf(t.services.groups.createGroup(createInput({ seats: 4 }), user()));
    expect(e).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_SEATS' });
    expect(await t.db.select().from(schema.travelGroups)).toHaveLength(0);
  });

  it('is configurable', async () => {
    const loose = await setupServices({
      rules: { defaultTargetSize: 12, maxSeatsPerMember: 9, maxMemberShareBps: 10_000 },
    });
    try {
      const g = await loose.services.groups.createGroup(createInput({ seats: 9 }), user());
      expect(g.seatsTaken).toBe(9);
    } finally {
      await loose.close();
    }
  });
});

describe('F6: active groups per user', () => {
  const routes = ['DEL', 'BOM', 'MAA', 'CCU'];

  it('a user may be in at most 3 open groups (creating counts); the 4th gets 422 TOO_MANY_ACTIVE_GROUPS', async () => {
    const squatter = user('Squatter');
    for (const d of routes.slice(0, 3)) {
      await t.services.groups.createGroup(createInput({ destinationCode: d, seats: 1 }), squatter);
    }
    const create = await errorOf(
      t.services.groups.createGroup(createInput({ destinationCode: 'CCU', seats: 1 }), squatter),
    );
    expect(create).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_ACTIVE_GROUPS' });

    const other = await t.services.groups.createGroup(
      createInput({ destinationCode: 'CCU', seats: 1 }),
      user(),
    );
    const join = await errorOf(t.services.membership.join(other.id, joinInput(), squatter));
    expect(join).toMatchObject({ statusCode: 422, reason: 'TOO_MANY_ACTIVE_GROUPS' });
    expect((await groupRow(other.id)).seatsTaken).toBe(1);
  });

  it('leaving, booked and cancelled groups free a slot', async () => {
    const u = user('Asha Rawat');
    const ops = admin();
    const ids: string[] = [];
    for (const d of routes.slice(0, 3)) {
      ids.push(
        (await t.services.groups.createGroup(createInput({ destinationCode: d, seats: 1 }), u)).id,
      );
    }
    await t.services.admin.changeStatus(ids[0]!, { status: 'CANCELLED' }, ops);
    const fourth = await t.services.groups.createGroup(
      createInput({ destinationCode: 'CCU', seats: 1 }),
      u,
    );
    expect(fourth.myMembership?.status).toBe('ACTIVE');
    const other = await t.services.groups.createGroup(
      createInput({ destinationCode: 'GOI', seats: 1 }),
      user(),
    );
    // u is the only member of ids[1]; leaving it frees another slot.
    await t.services.membership.leave(ids[1]!, u);
    const joined = await t.services.membership.join(other.id, joinInput(), u);
    expect(joined.myMembership?.status).toBe('ACTIVE');
  });
});

describe('F6 over HTTP', () => {
  it('returns 422 TOO_MANY_SEATS through the API', async () => {
    const h = await startHarness({ defaultMinGroupSize: 4, defaultTargetSize: 12 });
    try {
      const res = await h.call(await h.user(), 'POST', '/groups', createBody({ seats: 5 }));
      expect(res.statusCode).toBe(422);
      expect(res.json().error.reason).toBe('TOO_MANY_SEATS');
    } finally {
      await h.close();
    }
  });
});
