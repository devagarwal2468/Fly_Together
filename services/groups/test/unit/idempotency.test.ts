import { describe, expect, it } from 'vitest';
import { BusinessRuleError, ConflictError, ValidationError } from '@ft/platform';
import {
  canonicalJson,
  hashRequest,
  IdempotencyService,
  parseIdempotencyKey,
  type IdempotencyStore,
  type ReserveResult,
} from '../../src/services/idempotency';

describe('request hashing', () => {
  it('ignores object key order', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[1,{"x":1,"y":2}]},"b":1}',
    );
    expect(hashRequest('POST /groups', { seats: 1, from: 'BLR' })).toBe(
      hashRequest('POST /groups', { from: 'BLR', seats: 1 }),
    );
  });

  it('changes when the body or the route changes', () => {
    const h = hashRequest('POST /groups/a/join', { seats: 1 });
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRequest('POST /groups/a/join', { seats: 2 })).not.toBe(h);
    expect(hashRequest('POST /groups/b/join', { seats: 1 })).not.toBe(h);
  });

  it('treats a missing body like an empty one', () => {
    expect(hashRequest('POST /x', undefined)).toBe(hashRequest('POST /x', null));
  });
});

describe('parseIdempotencyKey', () => {
  it('accepts absent or printable keys up to 255 chars', () => {
    expect(parseIdempotencyKey(undefined)).toBeUndefined();
    expect(parseIdempotencyKey(' 7f3c-key ')).toBe('7f3c-key');
  });
  it('rejects empty, oversized, repeated or non-printable keys', () => {
    for (const bad of ['', 'a'.repeat(256), 'has space', 'ta\tb', ['a', 'b']]) {
      expect(() => parseIdempotencyKey(bad)).toThrow(ValidationError);
    }
  });
});

class MemoryStore implements IdempotencyStore {
  rows = new Map<string, { hash: string; statusCode: number | null; body: unknown }>();
  async reserve(userId: string, key: string, _route: string, hash: string): Promise<ReserveResult> {
    const id = `${userId}:${key}`;
    const row = this.rows.get(id);
    if (!row) {
      this.rows.set(id, { hash, statusCode: null, body: null });
      return { kind: 'new' };
    }
    if (row.hash !== hash) return { kind: 'mismatch' };
    if (row.statusCode == null) return { kind: 'in-progress' };
    return { kind: 'replay', statusCode: row.statusCode, body: row.body };
  }
  async complete(userId: string, key: string, statusCode: number, body: unknown) {
    const row = this.rows.get(`${userId}:${key}`)!;
    row.statusCode = statusCode;
    row.body = body;
  }
  async release(userId: string, key: string) {
    this.rows.delete(`${userId}:${key}`);
  }
}

describe('IdempotencyService', () => {
  const route = 'POST /groups/g1/join';

  it('runs the handler once and replays the stored response', async () => {
    const svc = new IdempotencyService(new MemoryStore());
    let calls = 0;
    const handler = async () => ({ statusCode: 201, body: { n: ++calls } });
    const first = await svc.execute('u1', 'k1', route, { seats: 1 }, handler);
    const second = await svc.execute('u1', 'k1', route, { seats: 1 }, handler);
    expect(first).toEqual({ statusCode: 201, body: { n: 1 }, replayed: false });
    expect(second).toEqual({ statusCode: 201, body: { n: 1 }, replayed: true });
    expect(calls).toBe(1);
  });

  it('runs every time without a key', async () => {
    const svc = new IdempotencyService(new MemoryStore());
    let calls = 0;
    const handler = async () => ({ statusCode: 200, body: ++calls });
    await svc.execute('u1', undefined, route, {}, handler);
    await svc.execute('u1', undefined, route, {}, handler);
    expect(calls).toBe(2);
  });

  it('refuses the same key with a different body (422 IDEMPOTENCY_KEY_REUSED)', async () => {
    const svc = new IdempotencyService(new MemoryStore());
    await svc.execute('u1', 'k1', route, { seats: 1 }, async () => ({ statusCode: 201, body: {} }));
    const err = await svc
      .execute('u1', 'k1', route, { seats: 2 }, async () => ({ statusCode: 201, body: {} }))
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BusinessRuleError);
    expect((err as BusinessRuleError).reason).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('scopes keys per user', async () => {
    const svc = new IdempotencyService(new MemoryStore());
    await svc.execute('u1', 'k1', route, { seats: 1 }, async () => ({
      statusCode: 201,
      body: 'a',
    }));
    const r = await svc.execute('u2', 'k1', route, { seats: 1 }, async () => ({
      statusCode: 201,
      body: 'b',
    }));
    expect(r.body).toBe('b');
  });

  it('frees the key when the handler fails so a retry can succeed', async () => {
    const svc = new IdempotencyService(new MemoryStore());
    await expect(
      svc.execute('u1', 'k1', route, {}, async () => {
        throw new BusinessRuleError('GROUP_FULL', 'full');
      }),
    ).rejects.toThrow('full');
    const r = await svc.execute('u1', 'k1', route, {}, async () => ({ statusCode: 200, body: 1 }));
    expect(r).toMatchObject({ replayed: false, body: 1 });
  });

  it('reports a concurrent duplicate as 409 IDEMPOTENCY_IN_PROGRESS', async () => {
    const store = new MemoryStore();
    const svc = new IdempotencyService(store);
    await store.reserve('u1', 'k1', route, hashRequest(route, {}));
    const err = await svc
      .execute('u1', 'k1', route, {}, async () => ({ statusCode: 200, body: 1 }))
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect((err as ConflictError).reason).toBe('IDEMPOTENCY_IN_PROGRESS');
  });
});
