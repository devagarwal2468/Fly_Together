import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/db/schema';
import { admin, createInput, joinInput, quoteInput, setupServices, user } from '../helpers';

/**
 * Docs inconsistency (1): lists used targetGroupFare even when an airline quote was active, so a
 * group showed a different fare in a list than on its detail page.
 */
type Ctx = Awaited<ReturnType<typeof setupServices>>;
let t: Ctx;
beforeEach(async () => {
  t = await setupServices({ rules: { defaultMinGroupSize: 3, defaultTargetSize: 12 } });
});
afterEach(async () => t.close());

async function quotedGroup() {
  const ops = admin();
  const g = await t.services.groups.createGroup(
    createInput({ seats: 2, referenceIndividualFare: 600_000 }),
    user(),
  );
  await t.services.membership.join(g.id, joinInput(), user());
  await t.services.admin.updateGroup(g.id, { targetGroupFare: 500_000 }, ops);
  await t.services.admin.changeStatus(g.id, { status: 'REQUESTING_QUOTES' }, ops);
  await t.services.quotes.addQuote(g.id, quoteInput({ farePerSeat: 450_000 }), ops);
  return { g, ops };
}

const fareOf = (dto: {
  fareBasis?: unknown;
  fareEstimate?: { groupFareTotal: number } | null;
}) => ({
  fareBasis: dto.fareBasis,
  groupFareTotal: dto.fareEstimate?.groupFareTotal,
});

describe('fareEstimate in lists uses the active quote, like the detail endpoint', () => {
  it('admin list', async () => {
    const { g } = await quotedGroup();
    const detail = await t.services.groups.getGroup(g.id, undefined);
    expect(fareOf(detail)).toEqual({ fareBasis: 'QUOTE', groupFareTotal: 450_000 });
    const page = await t.services.admin.listGroups({ limit: 20 });
    expect(fareOf(page.groups.find((x) => x.id === g.id)!)).toEqual(fareOf(detail));
  });

  it('search and featured', async () => {
    const { g } = await quotedGroup();
    // Lists only show joinable groups; put the quoted group in a joinable status directly.
    await t.db
      .update(schema.travelGroups)
      .set({ status: 'REQUESTING_QUOTES' })
      .where(eq(schema.travelGroups.id, g.id));
    const detail = await t.services.groups.getGroup(g.id, undefined);
    const [found] = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10' },
      undefined,
    );
    expect(fareOf(found!)).toEqual({ fareBasis: 'QUOTE', groupFareTotal: 450_000 });
    expect(fareOf(found!)).toEqual(fareOf(detail));
    const [featured] = await t.services.groups.featured(6);
    expect(fareOf(featured!)).toEqual(fareOf(detail));
  });

  it('groups without a quote still use the target estimate', async () => {
    const g = await t.services.groups.createGroup(
      createInput({ seats: 1, referenceIndividualFare: 600_000 }),
      user(),
    );
    await t.services.admin.updateGroup(g.id, { targetGroupFare: 500_000 }, admin());
    const [found] = await t.services.groups.search(
      { from: 'BLR', to: 'DEL', date: '2027-03-10' },
      undefined,
    );
    expect(fareOf(found!)).toEqual({ fareBasis: 'ESTIMATE', groupFareTotal: 500_000 });
  });
});
