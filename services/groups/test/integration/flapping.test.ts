import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { AppError } from '@ft/platform';
import * as schema from '../../src/db/schema';
import { admin, createInput, joinInput, setupServices, user } from '../helpers';

/** F7: join/leave loops must not spam every member or grow tables without limit. */
type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 3, defaultTargetSize: 12 } });
});
afterEach(async () => t.close());

const HOUR = 3_600_000;

const errorOf = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  if (!(e instanceof AppError)) throw new Error(`expected AppError, got ${String(e)}`);
  return e;
};

const statusEvents = async () =>
  (await t.db.select().from(schema.outboxEvents))
    .filter((e) => e.type === 'group.status_changed')
    .map((e) => e.payload as { from: string; to: string; recipientUserIds: string[] });

const history = async (groupId: string) =>
  (
    await t.db
      .select()
      .from(schema.groupStatusHistory)
      .where(eq(schema.groupStatusHistory.groupId, groupId))
  )
    .sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime())
    .map((h) => `${h.fromStatus ?? '∅'}→${h.toStatus}`);

const groupRow = async (id: string) =>
  (await t.db.select().from(schema.travelGroups).where(eq(schema.travelGroups.id, id)))[0]!;

describe('F7: rejoin cooldown', () => {
  it('refuses a rejoin within REJOIN_COOLDOWN_HOURS (default 24) with 422 REJOIN_COOLDOWN', async () => {
    expect(t.rules.rejoinCooldownHours).toBe(24);
    const g = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const ravi = user('Ravi Kumar');
    await t.services.membership.join(g.id, joinInput(), ravi);
    await t.services.membership.leave(g.id, ravi);
    t.clock.advance(23 * HOUR);
    const e = await errorOf(t.services.membership.join(g.id, joinInput(), ravi));
    expect(e).toMatchObject({ statusCode: 422, reason: 'REJOIN_COOLDOWN' });
    expect((await groupRow(g.id)).seatsTaken).toBe(1);
    t.clock.advance(HOUR + 1000);
    const again = await t.services.membership.join(g.id, joinInput(), ravi);
    expect(again.myMembership?.status).toBe('ACTIVE');
  });

  it('only affects the group that was left', async () => {
    const a = await t.services.groups.createGroup(createInput({ seats: 1 }), user());
    const b = await t.services.groups.createGroup(
      createInput({ seats: 1, destinationCode: 'BOM' }),
      user(),
    );
    const ravi = user('Ravi Kumar');
    await t.services.membership.join(a.id, joinInput(), ravi);
    await t.services.membership.leave(a.id, ravi);
    const other = await t.services.membership.join(b.id, joinInput(), ravi);
    expect(other.myMembership?.status).toBe('ACTIVE');
  });

  it('is configurable (0 disables it)', async () => {
    const loose = await setupServices({ rules: { rejoinCooldownHours: 0 } });
    try {
      const g = await loose.services.groups.createGroup(createInput({ seats: 1 }), user());
      const ravi = user();
      await loose.services.membership.join(g.id, joinInput(), ravi);
      await loose.services.membership.leave(g.id, ravi);
      const again = await loose.services.membership.join(g.id, joinInput(), ravi);
      expect(again.myMembership?.status).toBe('ACTIVE');
    } finally {
      await loose.close();
    }
  });
});

describe('F7: only the first MIN_REACHED is announced', () => {
  it('records min_reached_at once and announces only the first upward crossing', async () => {
    const asha = user('Asha Rawat');
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
    expect((await groupRow(g.id)).minReachedAt).toBeNull();

    const attackers = [user('A One'), user('A Two'), user('A Three')];
    // First crossing: announced to every member.
    t.clock.advance(1000);
    await t.services.membership.join(g.id, joinInput(), attackers[0]!);
    const firstAt = (await groupRow(g.id)).minReachedAt;
    expect(firstAt).toBeInstanceOf(Date);
    // Flapping: leave (down), others join (up), leave (down) ...
    for (const a of attackers) {
      t.clock.advance(1000);
      if (a !== attackers[0]) await t.services.membership.join(g.id, joinInput(), a);
      t.clock.advance(1000);
      await t.services.membership.leave(g.id, a);
    }
    const events = await statusEvents();
    expect(events.map((e) => `${e.from}→${e.to}`)).toEqual(['GATHERING→MIN_REACHED']);
    expect(events[0]!.recipientUserIds).toEqual([asha.userId, attackers[0]!.userId]);
    // The flips are still recorded in history.
    expect(await history(g.id)).toEqual([
      '∅→GATHERING',
      'GATHERING→MIN_REACHED',
      'MIN_REACHED→GATHERING',
      'GATHERING→MIN_REACHED',
      'MIN_REACHED→GATHERING',
      'GATHERING→MIN_REACHED',
      'MIN_REACHED→GATHERING',
    ]);
    expect((await groupRow(g.id)).minReachedAt).toEqual(firstAt);
  });

  it('admin-made transitions still emit events and also set min_reached_at', async () => {
    const asha = user();
    const ops = admin();
    const g = await t.services.groups.createGroup(createInput({ seats: 2 }), asha);
    await t.services.admin.updateGroup(g.id, { minGroupSize: 2 }, ops); // automatic, first: announced
    await t.services.admin.changeStatus(g.id, { status: 'GATHERING', note: 'Hold on' }, ops);
    await t.services.admin.changeStatus(g.id, { status: 'MIN_REACHED' }, ops);
    expect((await statusEvents()).map((e) => `${e.from}→${e.to}`)).toEqual([
      'GATHERING→MIN_REACHED',
      'MIN_REACHED→GATHERING',
      'GATHERING→MIN_REACHED',
    ]);

    const other = await t.services.groups.createGroup(
      createInput({ seats: 1, destinationCode: 'BOM' }),
      user(),
    );
    await t.services.admin.updateGroup(other.id, { minGroupSize: 2 }, ops);
    await t.services.membership.join(other.id, joinInput(), user());
    expect((await groupRow(other.id)).minReachedAt).toBeInstanceOf(Date);
  });
});
