import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { count, eq } from 'drizzle-orm';
import { signPayload } from '@ft/platform';
import { createEventKeyPair } from '@ft/platform/testing';
import { notifications, processedEvents } from '../../src/db/schema';
import { GROUPS_SECRET, SECRET, makeEvent, postEvent, quoteAdded, setupApp } from './helpers';

let ctx: Awaited<ReturnType<typeof setupApp>>;
beforeAll(async () => {
  ctx = await setupApp();
});
afterAll(async () => ctx.close());

async function countFor(userId: string) {
  const [r] = await ctx.db
    .select({ n: count() })
    .from(notifications)
    .where(eq(notifications.userId, userId));
  return Number(r!.n);
}

describe('POST /internal/events', () => {
  it('a signed user.registered event creates a welcome item for that user', async () => {
    const ev = makeEvent('user.registered', {
      userId: 'new-user',
      name: 'Asha',
      recipientUserIds: ['new-user'],
    });
    const res = await postEvent(ctx.app, ev);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, duplicate: false });
    const rows = await ctx.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, 'new-user'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'WELCOME', eventId: ev.id, readAt: null });
  });

  it('a signed quote event fans out one item per recipient', async () => {
    const res = await postEvent(ctx.app, quoteAdded(['fan-1', 'fan-2', 'fan-3']));
    expect(res.statusCode).toBe(200);
    for (const u of ['fan-1', 'fan-2', 'fan-3']) expect(await countFor(u)).toBe(1);
  });

  it('a replayed event id is acknowledged but creates no duplicates', async () => {
    const ev = quoteAdded(['replay-1', 'replay-2']);
    expect((await postEvent(ctx.app, ev)).json()).toEqual({ ok: true, duplicate: false });
    const again = await postEvent(ctx.app, ev);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ ok: true, duplicate: true });
    expect(await countFor('replay-1')).toBe(1);
    expect(await countFor('replay-2')).toBe(1);
  });

  it('rejects a bad signature with 401 and writes nothing', async () => {
    const ev = quoteAdded(['sig-victim']);
    const res = await postEvent(ctx.app, ev, { secret: createEventKeyPair().privateKey });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
    expect(await countFor('sig-victim')).toBe(0);
    const [dedupe] = await ctx.db
      .select({ n: count() })
      .from(processedEvents)
      .where(eq(processedEvents.eventId, ev.id));
    expect(Number(dedupe!.n)).toBe(0);
  });

  // F9: groups' private key cannot vouch for an identity event (each producer has its own key).
  it("rejects an identity event signed with groups' private key: 401, nothing written", async () => {
    const ev = makeEvent('user.registered', {
      userId: 'forged-welcome',
      name: 'Forged',
      recipientUserIds: ['forged-welcome'],
    });
    const forged = await postEvent(ctx.app, ev, { secret: GROUPS_SECRET });
    expect(forged.statusCode).toBe(401);
    expect(await countFor('forged-welcome')).toBe(0);
    // The same event signed by identity is accepted.
    expect((await postEvent(ctx.app, ev, { secret: SECRET })).statusCode).toBe(200);
    expect(await countFor('forged-welcome')).toBe(1);
  });

  it('rejects a missing signature with 401', async () => {
    const res = await postEvent(ctx.app, quoteAdded(['sig-missing']), { signature: null });
    expect(res.statusCode).toBe(401);
    expect(await countFor('sig-missing')).toBe(0);
  });

  it('rejects a body altered after signing with 401', async () => {
    const ev = quoteAdded(['tamper']);
    const sig = signPayload(GROUPS_SECRET, JSON.stringify(ev));
    const tampered = { ...ev, payload: { ...ev.payload, recipientUserIds: ['attacker'] } };
    const res = await postEvent(ctx.app, tampered, { signature: sig });
    expect(res.statusCode).toBe(401);
    expect(await countFor('attacker')).toBe(0);
  });

  it('rejects a stale signature (outside the 5-minute window) with 401', async () => {
    const ev = quoteAdded(['stale']);
    const raw = JSON.stringify(ev);
    const sig = signPayload(GROUPS_SECRET, raw, new Date(Date.now() - 6 * 60_000));
    expect((await postEvent(ctx.app, raw, { signature: sig })).statusCode).toBe(401);
  });

  it('rejects a signed but invalid envelope with 400', async () => {
    const res = await postEvent(ctx.app, { id: 'not-a-uuid', type: 'group.unknown', payload: {} });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });

  it('is not reachable without the internal route prefix', async () => {
    const res = await ctx.app.inject({ method: 'POST', url: '/events', payload: {} });
    expect(res.statusCode).toBe(404);
  });

  it('user.erased deletes every inbox item of that user and nobody else (DPDP erasure)', async () => {
    await postEvent(
      ctx.app,
      makeEvent('user.registered', {
        userId: 'erase-me',
        name: 'Ravi',
        recipientUserIds: ['erase-me'],
      }),
    );
    await postEvent(ctx.app, quoteAdded(['erase-me', 'keep-me']));
    expect(await countFor('erase-me')).toBe(2);
    const res = await postEvent(
      ctx.app,
      makeEvent('user.erased', { userId: 'erase-me', recipientUserIds: [] }),
    );
    expect(res.statusCode).toBe(200);
    expect(await countFor('erase-me')).toBe(0);
    expect(await countFor('keep-me')).toBe(1);
  });
});
