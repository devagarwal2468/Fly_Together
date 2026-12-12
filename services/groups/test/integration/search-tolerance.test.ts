import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBody, startHarness, type Harness } from './harness';

/** Docs inconsistency (2): omitted toleranceDays → MATCH_TOLERANCE_DAYS; sent → honoured (0–3). */
let h: Harness;
beforeEach(async () => {
  h = await startHarness({ matchToleranceDays: 2 });
});
afterEach(async () => h.close());

const search = (extra = '') =>
  h.call(undefined, 'GET', `/groups/search?from=BLR&to=DEL&date=2027-03-12${extra}`);

describe('search toleranceDays', () => {
  it('uses the server MATCH_TOLERANCE_DAYS when omitted and honours an explicit value', async () => {
    await h.call(await h.user(), 'POST', '/groups', createBody({ travelDate: '2027-03-10' }));
    expect((await search()).json().groups).toHaveLength(1);
    expect((await search('&toleranceDays=0')).json().groups).toHaveLength(0);
    expect((await search('&toleranceDays=1')).json().groups).toHaveLength(0);
    expect((await search('&toleranceDays=3')).json().groups).toHaveLength(1);
  });

  it('rejects a tolerance above 3 days (400)', async () => {
    expect((await search('&toleranceDays=4')).statusCode).toBe(400);
  });
});
