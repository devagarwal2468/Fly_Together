import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { confirmBody, createBody, quoteBody, startHarness, type Harness } from './harness';

/** Docs inconsistency (5): the request hash covers the parsed, validated input, not the raw body. */
let h: Harness;
beforeEach(async () => {
  h = await startHarness({ defaultMinGroupSize: 2, defaultTargetSize: 12 });
});
afterEach(async () => h.close());

const key = (k: string) => ({ 'idempotency-key': k });

describe('idempotency hash on validated input', () => {
  it('treats a body with an explicit default as the same request', async () => {
    const g = (await h.call(await h.user(), 'POST', '/groups', createBody({ seats: 1 }))).json();
    const ravi = await h.user('Ravi Kumar');
    const url = `/groups/${g.id}/join`;
    const a = await h.call(ravi, 'POST', url, { seats: 2 }, key('join-1'));
    expect(a.statusCode).toBe(200);
    const b = await h.call(
      ravi,
      'POST',
      url,
      { seats: 2, shareNameWithGroup: false },
      key('join-1'),
    );
    expect(b.statusCode).toBe(200);
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(b.json()).toEqual(a.json());
    const c = await h.call(
      ravi,
      'POST',
      url,
      { seats: 2, shareNameWithGroup: true },
      key('join-1'),
    );
    expect(c.json().error.reason).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('ignores unknown fields and whitespace that validation normalises', async () => {
    const asha = await h.user('Asha Rawat');
    const ops = await h.admin();
    const g = (await h.call(asha, 'POST', '/groups', createBody({ seats: 2 }))).json();
    await h.call(ops, 'POST', `/admin/groups/${g.id}/status`, { status: 'REQUESTING_QUOTES' });
    await h.call(ops, 'POST', `/admin/groups/${g.id}/quotes`, quoteBody());
    const url = `/groups/${g.id}/quote-response`;
    const a = await h.call(asha, 'POST', url, confirmBody(2), key('resp-1'));
    expect(a.statusCode).toBe(200);
    const messy = {
      ...confirmBody(2),
      passengers: [{ fullName: '  Asha   Rawat ' }, { fullName: 'Asha Rawat B' }],
      unknownField: 'dropped by zod',
    };
    const b = await h.call(asha, 'POST', url, messy, key('resp-1'));
    expect(b.statusCode).toBe(200);
    expect(b.headers['idempotent-replayed']).toBe('true');
  });
});
