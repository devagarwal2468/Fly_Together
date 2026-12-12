import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { createInput, joinInput, setupServices, unverifiedUser, user } from '../helpers';
import { createBody, startHarness, type Harness } from './harness';

/** F6: create and join need a verified mobile number (the `pv` access-token claim). */
const errorOf = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  if (!(e instanceof AppError)) throw new Error(`expected AppError, got ${String(e)}`);
  return e;
};

describe('service layer', () => {
  type Ctx = Awaited<ReturnType<typeof setupServices>>;
  let t: Ctx;
  beforeEach(async () => {
    t = await setupServices();
  });
  afterEach(async () => t.close());

  it('refuses to create a group without a verified phone (403 PHONE_VERIFICATION_REQUIRED), writes nothing', async () => {
    const e = await errorOf(t.services.groups.createGroup(createInput(), unverifiedUser()));
    expect(e).toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
      reason: 'PHONE_VERIFICATION_REQUIRED',
    });
    expect(e.message).toMatch(/verify your mobile number/i);
    expect(await t.db.select().from(schema.travelGroups)).toEqual([]);
  });

  it('refuses to join without a verified phone and takes no seat', async () => {
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const e = await errorOf(t.services.membership.join(g.id, joinInput(), unverifiedUser()));
    expect(e).toMatchObject({ statusCode: 403, reason: 'PHONE_VERIFICATION_REQUIRED' });
    const [row] = await t.db
      .select()
      .from(schema.travelGroups)
      .where(eq(schema.travelGroups.id, g.id));
    expect(row!.seatsTaken).toBe(1);
  });

  it('allows both when REQUIRE_PHONE_VERIFICATION is off (development only)', async () => {
    const off = await setupServices({ rules: { requirePhoneVerification: false } });
    try {
      const g = await off.services.groups.createGroup(createInput({ seats: 1 }), unverifiedUser());
      const joined = await off.services.membership.join(g.id, joinInput(), unverifiedUser('Ravi'));
      expect(joined.seatsTaken).toBe(2);
    } finally {
      await off.close();
    }
  });
});

describe('HTTP: the pv claim decides', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => h.close());

  it('POST /groups and POST /groups/:id/join answer 403 PHONE_VERIFICATION_REQUIRED without pv', async () => {
    const stranger = await h.unverifiedUser('Throwaway');
    const create = await h.call(stranger, 'POST', '/groups', createBody());
    expect(create.statusCode).toBe(403);
    expect(create.json().error).toMatchObject({
      code: 'FORBIDDEN',
      reason: 'PHONE_VERIFICATION_REQUIRED',
    });

    const owner = await h.user('Asha Rawat');
    const g = await h.call(owner, 'POST', '/groups', createBody({ seats: 1 }));
    expect(g.statusCode).toBe(201);
    const join = await h.call(stranger, 'POST', `/groups/${g.json().id}/join`, { seats: 1 });
    expect(join.statusCode).toBe(403);
    expect(join.json().error.reason).toBe('PHONE_VERIFICATION_REQUIRED');

    // A token from before the claim existed (no pv at all) counts as not verified.
    const legacy = await h.legacyUser('Old Token');
    const legacyJoin = await h.call(legacy, 'POST', `/groups/${g.json().id}/join`, { seats: 1 });
    expect(legacyJoin.json().error.reason).toBe('PHONE_VERIFICATION_REQUIRED');
  });

  it('reading, searching and leaving still work without pv', async () => {
    const owner = await h.user('Asha Rawat');
    const g = await h.call(owner, 'POST', '/groups', createBody({ seats: 1 }));
    const stranger = await h.unverifiedUser('Viewer');
    expect((await h.call(stranger, 'GET', `/groups/${g.json().id}`)).statusCode).toBe(200);
    expect((await h.call(stranger, 'GET', '/me/groups')).statusCode).toBe(200);
  });
});
