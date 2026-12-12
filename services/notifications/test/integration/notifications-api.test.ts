import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ListNotificationsResponse, NotificationDto } from '@ft/contracts';
import { makeEvent, postEvent, quoteAdded, setupApp, GROUP } from './helpers';

let ctx: Awaited<ReturnType<typeof setupApp>>;
let alice: string;
let bob: string;
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeAll(async () => {
  ctx = await setupApp();
  alice = await ctx.tokenFor('alice');
  bob = await ctx.tokenFor('bob');
  // alice: welcome + 3 quote items; bob: 1 quote item
  await postEvent(
    ctx.app,
    makeEvent('user.registered', { userId: 'alice', name: 'Alice', recipientUserIds: ['alice'] }),
  );
  for (let i = 0; i < 3; i++)
    await postEvent(ctx.app, quoteAdded(i === 0 ? ['alice', 'bob'] : ['alice']));
});
afterAll(async () => ctx.close());

const list = (token: string, query = '') =>
  ctx.app.inject({ method: 'GET', url: `/notifications${query}`, headers: auth(token) });

describe('authentication', () => {
  it.each([
    ['GET', '/notifications'],
    ['POST', `/notifications/${GROUP}/read`],
    ['POST', '/notifications/read-all'],
  ] as const)('%s %s without a token → 401', async (method, url) => {
    const res = await ctx.app.inject({ method, url });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a forged token with 401', async () => {
    const res = await list('eyJhbGciOiJub25lIn0.eyJzdWIiOiJhbGljZSJ9.');
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /notifications', () => {
  it('returns only the caller’s items, newest first, with unread count', async () => {
    const res = await list(alice);
    expect(res.statusCode).toBe(200);
    const body = ListNotificationsResponse.parse(res.json());
    expect(body.items).toHaveLength(4);
    expect(body.unreadCount).toBe(4);
    expect(body.nextCursor).toBeNull();
    const created = body.items.map((i) => i.createdAt);
    expect([...created].sort().reverse()).toEqual(created);

    const bobs = ListNotificationsResponse.parse((await list(bob)).json());
    expect(bobs.items.map((i) => i.type)).toEqual(['QUOTE_ADDED']);
    expect(bobs.items[0]!.link).toBe(`/groups/${GROUP}`);
  });

  it('pages with an opaque cursor without overlap', async () => {
    const p1 = ListNotificationsResponse.parse((await list(alice, '?limit=3')).json());
    expect(p1.items).toHaveLength(3);
    expect(p1.nextCursor).toEqual(expect.any(String));
    const p2 = ListNotificationsResponse.parse(
      (await list(alice, `?limit=3&cursor=${p1.nextCursor}`)).json(),
    );
    expect(p2.items).toHaveLength(1);
    expect(p2.nextCursor).toBeNull();
    const ids = [...p1.items, ...p2.items].map((i) => i.id);
    expect(new Set(ids).size).toBe(4);
  });

  it('rejects an invalid cursor or limit with 400', async () => {
    expect((await list(alice, '?cursor=garbage!!')).statusCode).toBe(400);
    expect((await list(alice, '?limit=500')).statusCode).toBe(400);
  });
});

describe('marking read', () => {
  it('POST /notifications/:id/read marks the caller’s own item', async () => {
    const [first] = ListNotificationsResponse.parse((await list(alice)).json()).items;
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/notifications/${first!.id}/read`,
      headers: auth(alice),
    });
    expect(res.statusCode).toBe(200);
    const dto = NotificationDto.parse(res.json());
    expect(dto.id).toBe(first!.id);
    expect(dto.readAt).not.toBeNull();

    const unread = ListNotificationsResponse.parse((await list(alice, '?unreadOnly=true')).json());
    expect(unread.unreadCount).toBe(3);
    expect(unread.items.map((i) => i.id)).not.toContain(first!.id);
  });

  it('BOLA: bob cannot mark alice’s item read (404) and it stays unread', async () => {
    const aliceUnread = ListNotificationsResponse.parse(
      (await list(alice, '?unreadOnly=true')).json(),
    ).items[0]!;
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/notifications/${aliceUnread.id}/read`,
      headers: auth(bob),
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
    const after = ListNotificationsResponse.parse((await list(alice, '?unreadOnly=true')).json());
    expect(after.items.map((i) => i.id)).toContain(aliceUnread.id);
  });

  it('BOLA: bob’s list never contains alice’s items', async () => {
    const aliceIds = ListNotificationsResponse.parse((await list(alice)).json()).items.map(
      (i) => i.id,
    );
    const bobIds = ListNotificationsResponse.parse((await list(bob)).json()).items.map((i) => i.id);
    expect(bobIds.some((id) => aliceIds.includes(id))).toBe(false);
  });

  it('rejects a malformed id with 400', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/notifications/not-a-uuid/read',
      headers: auth(alice),
    });
    expect(res.statusCode).toBe(400);
  });

  it('POST /notifications/read-all marks only the caller’s unread items', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/notifications/read-all',
      headers: auth(bob),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ updated: 1 });
    // alice untouched by bob's read-all
    expect(ListNotificationsResponse.parse((await list(alice)).json()).unreadCount).toBe(3);

    const mine = await ctx.app.inject({
      method: 'POST',
      url: '/notifications/read-all',
      headers: auth(alice),
    });
    expect(mine.json()).toEqual({ updated: 3 });
    expect(ListNotificationsResponse.parse((await list(alice)).json()).unreadCount).toBe(0);
  });
});
