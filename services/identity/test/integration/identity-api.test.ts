import { generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createLocalJWKSet, decodeJwt, decodeProtectedHeader, jwtVerify, SignJWT } from 'jose';
import {
  AdminUserListResponse,
  AdminUserStats,
  AuthResult,
  ConsentDto,
  ErrorResponse,
  PhoneVerificationChallengeDto,
  UserDto,
} from '@ft/contracts';
import { TOKEN_AUDIENCE, TOKEN_ISSUER } from '@ft/platform';
import { consents, outboxEvents, refreshTokens, users } from '../../src/db/schema';
import { ADMIN, createTestApp, type TestApp } from '../support/app';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => t.close());

const PASSWORD = 'monsoon kites over the ghats';
let seq = 0;
function newUser(over: Record<string, unknown> = {}) {
  seq++;
  return {
    name: 'Asha Rawat',
    email: `traveller${seq}@example.com`,
    password: PASSWORD,
    acceptTerms: true,
    ...over,
  };
}
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function register(over: Record<string, unknown> = {}) {
  const res = await t.call({ method: 'POST', url: '/auth/register', payload: newUser(over) });
  expect(res.statusCode).toBe(201);
  return AuthResult.parse(res.json());
}
async function login(email: string, password: string, remoteAddress?: string) {
  return t.call({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
    ...(remoteAddress ? { remoteAddress } : {}),
  });
}
function expectError(res: { statusCode: number; json(): unknown }, status: number, code: string) {
  expect(res.statusCode).toBe(status);
  const body = ErrorResponse.parse(res.json());
  expect(body.error.code).toBe(code);
  expect(body.error.requestId).toBeTruthy();
  return body.error;
}

describe('health', () => {
  it('serves liveness and readiness', async () => {
    expect((await t.call({ method: 'GET', url: '/health/live' })).statusCode).toBe(200);
    const ready = await t.call({ method: 'GET', url: '/health/ready' });
    expect(ready.json()).toEqual({ status: 'ready', service: 'identity' });
  });
});

describe('POST /auth/register', () => {
  it('201 with an AuthResult, no-store caching, and a user.registered outbox row', async () => {
    const res = await t.call({
      method: 'POST',
      url: '/auth/register',
      payload: newUser({ email: '  Mixed.Case@Example.COM ', phone: '98765 43210' }),
    });
    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const r = AuthResult.parse(res.json());
    expect(r.user).toMatchObject({
      email: 'mixed.case@example.com',
      phone: '+919876543210',
      role: 'USER',
    });
    const events = await t.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.type, 'user.registered'));
    expect(events.some((e) => (e.payload as { userId: string }).userId === r.user.id)).toBe(true);
    const cs = await t.db.select().from(consents).where(eq(consents.userId, r.user.id));
    expect(cs.map((c) => c.purpose).sort()).toEqual(['account', 'group-booking-data-sharing']);
    expect(cs[0]!.ipHash).toMatch(/^hash-of-/);
  });

  it('stores an argon2id hash with the OWASP parameters', async () => {
    const r = await register();
    const [row] = await t.db.select().from(users).where(eq(users.id, r.user.id));
    expect(row!.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('409 CONFLICT EMAIL_TAKEN for a duplicate email (case-insensitive)', async () => {
    const r = await register();
    const res = await t.call({
      method: 'POST',
      url: '/auth/register',
      payload: newUser({ email: r.user.email.toUpperCase() }),
    });
    expect(expectError(res, 409, 'CONFLICT').reason).toBe('EMAIL_TAKEN');
  });

  it.each([
    ['missing acceptTerms', { acceptTerms: undefined }],
    ['acceptTerms false', { acceptTerms: false }],
    ['a 14-character password', { password: 'a'.repeat(14) }],
    ['a 129-character password', { password: 'a'.repeat(129) }],
    ['a blocklisted password', { password: 'PasswordPassword' }],
    ['an invalid email', { email: 'not-an-email' }],
    ['an invalid phone', { phone: '12345' }],
  ])('400 VALIDATION_FAILED envelope for %s', async (_label, over) => {
    const res = await t.call({ method: 'POST', url: '/auth/register', payload: newUser(over) });
    const err = expectError(res, 400, 'VALIDATION_FAILED');
    expect(Array.isArray(err.details)).toBe(true);
  });

  it('400 for malformed JSON', async () => {
    const res = await t.call({
      method: 'POST',
      url: '/auth/register',
      headers: { 'content-type': 'application/json' },
      payload: '{"name":',
    });
    expectError(res, 400, 'VALIDATION_FAILED');
  });
});

describe('POST /auth/login', () => {
  it('200 AuthResult for the right password', async () => {
    const r = await register();
    const res = await login(r.user.email, PASSWORD);
    expect(res.statusCode).toBe(200);
    expect(AuthResult.parse(res.json()).user.id).toBe(r.user.id);
  });

  it('identical 401 bodies (except request id) for a wrong password and an unknown email', async () => {
    const r = await register();
    const wrong = expectError(
      await login(r.user.email, 'not the right password'),
      401,
      'UNAUTHENTICATED',
    );
    const unknown = expectError(await login('ghost@example.com', PASSWORD), 401, 'UNAUTHENTICATED');
    expect(wrong.message).toBe('Invalid email or password');
    expect({ ...unknown, requestId: '' }).toEqual({ ...wrong, requestId: '' });
  });

  it('locks after 5 consecutive failures with a generic 429 TOO_MANY_ATTEMPTS', async () => {
    const r = await register();
    for (let i = 0; i < 4; i++) {
      expectError(await login(r.user.email, 'wrong wrong wrong'), 401, 'UNAUTHENTICATED');
    }
    const locked = expectError(await login(r.user.email, 'wrong wrong wrong'), 429, 'RATE_LIMITED');
    expect(locked.reason).toBe('TOO_MANY_ATTEMPTS');
    const stillLocked = expectError(await login(r.user.email, PASSWORD), 429, 'RATE_LIMITED');
    expect(stillLocked.message).toBe(locked.message);
  });

  it('40 parallel logins with the right password last issue no tokens (F1)', async () => {
    const r = await register();
    const passwords = Array.from({ length: 40 }, (_, i) =>
      i === 39 ? PASSWORD : `wrong guess number ${i}`,
    );
    const responses = await Promise.all(passwords.map((p) => login(r.user.email, p)));
    expect(responses.map((res) => res.statusCode)).not.toContain(200);
    for (const res of responses) expect(res.body).not.toContain('accessToken');
    const tokens = await t.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.userId, r.user.id));
    expect(tokens).toHaveLength(1); // from registration
  });

  // F3: lockout must not reveal which emails are registered, and an attacker must not be able to
  // lock the owner out.
  it('unknown and known emails get identical status and body after repeated failures', async () => {
    const r = await register();
    const unknownEmail = `ghost-${seq}@example.com`;
    const blank = (res: { statusCode: number; json(): unknown }) => {
      const body = res.json() as { error: Record<string, unknown> };
      return { status: res.statusCode, error: { ...body.error, requestId: '' } };
    };
    for (let i = 0; i < 7; i++) {
      const known = blank(await login(r.user.email, 'wrong wrong wrong'));
      const unknown = blank(await login(unknownEmail, 'wrong wrong wrong'));
      expect(unknown).toEqual(known);
      if (i >= 4) expect(known.status).toBe(429); // both throttled from the 5th failure
    }
    // Throttled with the right password too: still the same answer as for the unknown email.
    expect(blank(await login(r.user.email, PASSWORD))).toEqual(
      blank(await login(unknownEmail, PASSWORD)),
    );
  });

  it('the correct password from another IP still succeeds while an attacker IP is soft-locked', async () => {
    const r = await register();
    for (let i = 0; i < 5; i++) await login(r.user.email, 'attacker guess', '203.0.113.66');
    expectError(await login(r.user.email, PASSWORD, '203.0.113.66'), 429, 'RATE_LIMITED');
    const owner = await login(r.user.email, PASSWORD, '198.51.100.7');
    expect(owner.statusCode).toBe(200);
    expect(AuthResult.parse(owner.json()).user.id).toBe(r.user.id);
  });

  it('keys the soft lock on the gateway x-forwarded-for client when TRUST_PROXY is on', async () => {
    const proxied = await createTestApp({ trustProxy: true });
    try {
      const email = `proxied-${seq}@example.com`;
      const reg = await proxied.call({
        method: 'POST',
        url: '/auth/register',
        payload: { name: 'Asha Rawat', email, password: PASSWORD, acceptTerms: true },
      });
      expect(reg.statusCode).toBe(201);
      const via = (client: string, password: string) =>
        proxied.call({
          method: 'POST',
          url: '/auth/login',
          remoteAddress: '10.0.0.2', // the gateway
          headers: { 'x-forwarded-for': client },
          payload: { email, password },
        });
      for (let i = 0; i < 5; i++) await via('203.0.113.66', 'attacker guess');
      expect((await via('203.0.113.66', PASSWORD)).statusCode).toBe(429);
      expect((await via('198.51.100.7', PASSWORD)).statusCode).toBe(200);
    } finally {
      await proxied.close();
    }
  });

  it('400 for a missing password', async () => {
    const res = await t.call({ method: 'POST', url: '/auth/login', payload: { email: 'a@b.co' } });
    expectError(res, 400, 'VALIDATION_FAILED');
  });
});

describe('POST /auth/refresh and /auth/logout', () => {
  it('rotates the refresh token', async () => {
    const r = await register();
    const res = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: r.refreshToken },
    });
    expect(res.statusCode).toBe(200);
    const next = AuthResult.parse(res.json());
    expect(next.refreshToken).not.toBe(r.refreshToken);
    const rows = await t.db.select().from(refreshTokens).where(eq(refreshTokens.userId, r.user.id));
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((x) => x.familyId)).size).toBe(1);
  });

  it('reuse of a rotated token returns 401 and kills the whole family', async () => {
    const r = await register();
    const next = AuthResult.parse(
      (
        await t.call({
          method: 'POST',
          url: '/auth/refresh',
          payload: { refreshToken: r.refreshToken },
        })
      ).json(),
    );
    const reuse = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: r.refreshToken },
    });
    expectError(reuse, 401, 'UNAUTHENTICATED');
    const after = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: next.refreshToken },
    });
    expectError(after, 401, 'UNAUTHENTICATED');
  });

  it('logout revokes and answers 204 every time', async () => {
    const r = await register();
    for (let i = 0; i < 2; i++) {
      const res = await t.call({
        method: 'POST',
        url: '/auth/logout',
        payload: { refreshToken: r.refreshToken },
      });
      expect(res.statusCode).toBe(204);
      expect(res.body).toBe('');
    }
    const refresh = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: r.refreshToken },
    });
    expectError(refresh, 401, 'UNAUTHENTICATED');
  });

  it('400 for a malformed refresh token body', async () => {
    expectError(
      await t.call({ method: 'POST', url: '/auth/refresh', payload: { refreshToken: 'short' } }),
      400,
      'VALIDATION_FAILED',
    );
    expectError(
      await t.call({ method: 'POST', url: '/auth/logout', payload: {} }),
      400,
      'VALIDATION_FAILED',
    );
  });
});

describe('GET/PATCH /me', () => {
  it('returns the caller profile', async () => {
    const r = await register();
    const res = await t.call({ method: 'GET', url: '/me', headers: bearer(r.accessToken) });
    expect(res.statusCode).toBe(200);
    expect(UserDto.parse(res.json())).toEqual(r.user);
  });

  it('updates the profile and validates the home city', async () => {
    const r = await register();
    const ok = await t.call({
      method: 'PATCH',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { name: 'Asha R', homeCityCode: 'blr' },
    });
    expect(ok.statusCode).toBe(200);
    expect(UserDto.parse(ok.json())).toMatchObject({ name: 'Asha R', homeCityCode: 'BLR' });
    const bad = await t.call({
      method: 'PATCH',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { homeCityCode: 'ZZZ' },
    });
    expectError(bad, 400, 'VALIDATION_FAILED');
    const empty = await t.call({
      method: 'PATCH',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: {},
    });
    expectError(empty, 400, 'VALIDATION_FAILED');
  });

  it('ignores attempts to change role or email through PATCH /me', async () => {
    const r = await register();
    const res = await t.call({
      method: 'PATCH',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { name: 'Asha R', role: 'ADMIN', email: 'admin@example.com' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ role: 'USER', email: r.user.email });
  });
});

describe('access token verification', () => {
  let r: AuthResult;
  beforeAll(async () => {
    r = await register();
  });
  const sign = (
    opts: { key?: Parameters<SignJWT['sign']>[0]; typ?: string; exp?: number; alg?: string } = {},
  ) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ role: 'ADMIN', name: 'Mallory' })
      .setProtectedHeader({ alg: opts.alg ?? 'EdDSA', typ: opts.typ ?? 'at+jwt', kid: t.keys.kid })
      .setSubject(r.user.id)
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt(now - 10)
      .setExpirationTime(opts.exp ?? now + 600)
      .sign(opts.key ?? t.keys.privateKey);
  };

  it.each([
    ['no token', () => Promise.resolve(undefined)],
    [
      'a tampered payload',
      async () => {
        const [h, , s] = r.accessToken.split('.');
        const body = Buffer.from(
          JSON.stringify({
            sub: r.user.id,
            role: 'ADMIN',
            name: 'x',
            iss: TOKEN_ISSUER,
            aud: TOKEN_AUDIENCE,
            exp: 9999999999,
          }),
        ).toString('base64url');
        return `${h}.${body}.${s}`;
      },
    ],
    [
      'a tampered signature',
      async () => r.accessToken.slice(0, -4) + (r.accessToken.endsWith('AAAA') ? 'BBBB' : 'AAAA'),
    ],
    ['an expired token', () => sign({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ['a token from another key', () => sign({ key: generateKeyPairSync('ed25519').privateKey })],
    ['a token without typ at+jwt', () => sign({ typ: 'JWT' })],
    [
      'alg none',
      async () => {
        const h = Buffer.from(JSON.stringify({ alg: 'none', typ: 'at+jwt' })).toString('base64url');
        const b = Buffer.from(
          JSON.stringify({
            sub: r.user.id,
            role: 'ADMIN',
            name: 'x',
            iss: TOKEN_ISSUER,
            aud: TOKEN_AUDIENCE,
            exp: 9999999999,
          }),
        ).toString('base64url');
        return `${h}.${b}.`;
      },
    ],
    ['a non-Bearer scheme', async () => `Basic ${Buffer.from('a:b').toString('base64')}`],
  ])('401 on /me and /admin/users for %s', async (_label, make) => {
    const token = await make();
    const headers: Record<string, string> = {};
    if (token?.startsWith('Basic ')) headers.authorization = token;
    else if (token) headers.authorization = `Bearer ${token}`;
    expectError(await t.call({ method: 'GET', url: '/me', headers }), 401, 'UNAUTHENTICATED');
    expectError(
      await t.call({ method: 'GET', url: '/admin/users', headers }),
      401,
      'UNAUTHENTICATED',
    );
  });
});

describe('GET /.well-known/jwks.json', () => {
  it('publishes the Ed25519 public key; issued tokens verify against it', async () => {
    const res = await t.call({ method: 'GET', url: '/.well-known/jwks.json' });
    expect(res.statusCode).toBe(200);
    const jwks = res.json() as { keys: Record<string, string>[] };
    expect(jwks.keys).toHaveLength(1);
    const k = jwks.keys[0]!;
    expect(k).toMatchObject({
      kty: 'OKP',
      crv: 'Ed25519',
      alg: 'EdDSA',
      use: 'sig',
      kid: t.keys.kid,
    });
    expect(k.d).toBeUndefined();
    const r = await register();
    expect(decodeProtectedHeader(r.accessToken)).toMatchObject({
      kid: k.kid,
      alg: 'EdDSA',
      typ: 'at+jwt',
    });
    const { payload } = await jwtVerify(r.accessToken, createLocalJWKSet(jwks as never), {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
    expect(payload.sub).toBe(r.user.id);
  });
});

describe('consents', () => {
  it('lists and withdraws the caller’s consents; account consent needs deletion instead', async () => {
    const asha = await register();
    const ravi = await register({ name: 'Ravi Kumar' });
    const list = await t.call({
      method: 'GET',
      url: '/me/consents',
      headers: bearer(asha.accessToken),
    });
    expect(list.statusCode).toBe(200);
    const items = ConsentDto.array().parse(list.json());
    expect(items.map((c) => c.purpose).sort()).toEqual(['account', 'group-booking-data-sharing']);

    const w = await t.call({
      method: 'POST',
      url: '/me/consents/group-booking-data-sharing/withdraw',
      headers: bearer(ravi.accessToken),
    });
    expect(w.statusCode).toBe(200);
    expect(ConsentDto.parse(w.json()).withdrawnAt).not.toBeNull();

    // Ravi's withdrawal touched only Ravi's rows; there is no way to address Asha's.
    const ashaRows = await t.db.select().from(consents).where(eq(consents.userId, asha.user.id));
    expect(ashaRows.every((c) => c.withdrawnAt === null)).toBe(true);
    const raviList = ConsentDto.array().parse(
      (
        await t.call({ method: 'GET', url: '/me/consents', headers: bearer(ravi.accessToken) })
      ).json(),
    );
    const ashaIds = new Set(items.map((c) => c.id));
    expect(raviList.some((c) => ashaIds.has(c.id))).toBe(false);

    const acct = await t.call({
      method: 'POST',
      url: '/me/consents/account/withdraw',
      headers: bearer(asha.accessToken),
    });
    expect(expectError(acct, 422, 'BUSINESS_RULE').reason).toBe('USE_ACCOUNT_DELETION');
    const unknown = await t.call({
      method: 'POST',
      url: '/me/consents/marketing/withdraw',
      headers: bearer(asha.accessToken),
    });
    expectError(unknown, 400, 'VALIDATION_FAILED');
    expectError(await t.call({ method: 'GET', url: '/me/consents' }), 401, 'UNAUTHENTICATED');
  });
});

describe('POST /me/consents/:purpose/grant (F8d)', () => {
  it('re-grants a withdrawn data-sharing consent (201), is idempotent (200), and needs a token', async () => {
    const asha = await register({ name: 'Asha Grant' });
    const url = '/me/consents/group-booking-data-sharing';
    await t.call({ method: 'POST', url: `${url}/withdraw`, headers: bearer(asha.accessToken) });
    const g = await t.call({
      method: 'POST',
      url: `${url}/grant`,
      headers: bearer(asha.accessToken),
    });
    expect(g.statusCode).toBe(201);
    expect(ConsentDto.parse(g.json())).toMatchObject({ withdrawnAt: null });
    const again = await t.call({
      method: 'POST',
      url: `${url}/grant`,
      headers: bearer(asha.accessToken),
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(g.json().id);
    const rows = await t.db.select().from(consents).where(eq(consents.userId, asha.user.id));
    expect(rows).toHaveLength(3);
    // The consent evidence records the (hashed) client IP like registration does.
    expect(rows.find((r) => r.id === g.json().id)!.ipHash).toMatch(/^hash-of-/);
    expectError(await t.call({ method: 'POST', url: `${url}/grant` }), 401, 'UNAUTHENTICATED');
    expectError(
      await t.call({
        method: 'POST',
        url: '/me/consents/marketing/grant',
        headers: bearer(asha.accessToken),
      }),
      400,
      'VALIDATION_FAILED',
    );
  });
});

describe('DELETE /me (erasure)', () => {
  it('401 with a wrong password and nothing changes', async () => {
    const r = await register();
    const res = await t.call({
      method: 'DELETE',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { password: 'definitely not it' },
    });
    expectError(res, 401, 'UNAUTHENTICATED');
    expect(
      (await t.call({ method: 'GET', url: '/me', headers: bearer(r.accessToken) })).statusCode,
    ).toBe(200);
  });

  it('400 without a password', async () => {
    const r = await register();
    expectError(
      await t.call({ method: 'DELETE', url: '/me', headers: bearer(r.accessToken), payload: {} }),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('202, anonymises, ends sessions, and emits user.erased', async () => {
    const r = await register({ phone: '9876543210' });
    const res = await t.call({
      method: 'DELETE',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { password: PASSWORD },
    });
    expect(res.statusCode).toBe(202);
    const [row] = await t.db.select().from(users).where(eq(users.id, r.user.id));
    expect(row).toMatchObject({
      name: 'Deleted user',
      email: `deleted+${r.user.id}@invalid`,
      phone: null,
    });
    // The still-unexpired access token no longer opens the account.
    expectError(
      await t.call({ method: 'GET', url: '/me', headers: bearer(r.accessToken) }),
      401,
      'UNAUTHENTICATED',
    );
    expectError(await login(r.user.email, PASSWORD), 401, 'UNAUTHENTICATED');
    const refresh = await t.call({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: r.refreshToken },
    });
    expectError(refresh, 401, 'UNAUTHENTICATED');
    const events = await t.db
      .select()
      .from(outboxEvents)
      .where(eq(outboxEvents.type, 'user.erased'));
    expect(events.map((e) => e.payload)).toContainEqual({
      userId: r.user.id,
      recipientUserIds: [],
    });
  });

  it('leaves no trace of the name in the outbox (F8a)', async () => {
    const r = await register({ name: 'Kavya Unique-Surname' });
    const res = await t.call({
      method: 'DELETE',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { password: PASSWORD },
    });
    expect(res.statusCode).toBe(202);
    const rows = await t.db.select().from(outboxEvents);
    expect(JSON.stringify(rows)).not.toContain('Unique-Surname');
  });

  it('a user cannot erase someone else (the id always comes from the token)', async () => {
    const asha = await register();
    const ravi = await register();
    const res = await t.call({
      method: 'DELETE',
      url: '/me',
      headers: bearer(ravi.accessToken),
      payload: { password: PASSWORD },
    });
    expect(res.statusCode).toBe(202);
    expect(
      (await t.call({ method: 'GET', url: '/me', headers: bearer(asha.accessToken) })).statusCode,
    ).toBe(200);
  });
});

describe('admin', () => {
  let adminToken: string;
  beforeAll(async () => {
    const res = await login(ADMIN.email, ADMIN.password);
    expect(res.statusCode).toBe(200);
    const a = AuthResult.parse(res.json());
    expect(a.user.role).toBe('ADMIN');
    adminToken = a.accessToken;
  });

  it('403 for a USER on every /admin route', async () => {
    const u = await register();
    for (const url of ['/admin/users', '/admin/stats']) {
      expectError(
        await t.call({ method: 'GET', url, headers: bearer(u.accessToken) }),
        403,
        'FORBIDDEN',
      );
    }
  });

  it('lists users with keyset pagination', async () => {
    for (let i = 0; i < 3; i++) await register();
    const first = await t.call({
      method: 'GET',
      url: '/admin/users?limit=2',
      headers: bearer(adminToken),
    });
    expect(first.statusCode).toBe(200);
    const p1 = AdminUserListResponse.parse(first.json());
    expect(p1.items).toHaveLength(2);
    expect(p1.nextCursor).toBeTruthy();
    const second = await t.call({
      method: 'GET',
      url: `/admin/users?limit=2&cursor=${encodeURIComponent(p1.nextCursor!)}`,
      headers: bearer(adminToken),
    });
    const p2 = AdminUserListResponse.parse(second.json());
    const ids = [...p1.items, ...p2.items].map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('400 for a bad limit or cursor', async () => {
    expectError(
      await t.call({ method: 'GET', url: '/admin/users?limit=1000', headers: bearer(adminToken) }),
      400,
      'VALIDATION_FAILED',
    );
    expectError(
      await t.call({
        method: 'GET',
        url: '/admin/users?cursor=garbage',
        headers: bearer(adminToken),
      }),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('returns stats', async () => {
    const res = await t.call({ method: 'GET', url: '/admin/stats', headers: bearer(adminToken) });
    expect(res.statusCode).toBe(200);
    const s = AdminUserStats.parse(res.json());
    expect(s.admins).toBe(1);
    expect(s.totalUsers).toBeGreaterThan(1);
    expect(s.newUsersLast7Days).toBe(s.totalUsers);
  });
});

describe('phone verification (F6)', () => {
  const PHONE_URL = '/me/phone/verification';
  const sentCodes: string[] = [];
  /** The dev outbox route as a local script (seed, E2E) calls it: from loopback. */
  async function devCode(phone: string, remoteAddress = '127.0.0.1') {
    // app.inject directly, so the code is not recorded in t.bodies (checked at the end).
    return t.app.inject({
      method: 'GET',
      url: `/dev/sms-outbox/latest?phone=${encodeURIComponent(phone)}`,
      remoteAddress,
    });
  }
  async function codeFor(phone: string) {
    const res = await devCode(phone);
    expect(res.statusCode).toBe(200);
    const code = (res.json() as { code: string }).code;
    sentCodes.push(code);
    return code;
  }

  it('401 without a token', async () => {
    const res = await t.call({ method: 'POST', url: PHONE_URL, payload: { phone: '9876543210' } });
    expectError(res, 401, 'UNAUTHENTICATED');
  });

  it('400 for a number that is not an Indian mobile number', async () => {
    const r = await register();
    for (const phone of ['+1 2025550123', '5876543210', '98765']) {
      const res = await t.call({
        method: 'POST',
        url: PHONE_URL,
        headers: bearer(r.accessToken),
        payload: { phone },
      });
      expectError(res, 400, 'VALIDATION_FAILED');
    }
  });

  it('request → pending → confirm → refresh carries pv: true; GET /me shows phoneVerifiedAt', async () => {
    const r = await register();
    expect(decodeJwt(r.accessToken).pv).toBe(false);
    expect(r.user.phoneVerifiedAt).toBeNull();

    const sent = await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(r.accessToken),
      payload: { phone: '98765 43210' },
    });
    expect(sent.statusCode).toBe(202);
    expect(sent.headers['cache-control']).toBe('no-store');
    const challenge = PhoneVerificationChallengeDto.parse(sent.json());
    expect(challenge.maskedPhone).toBe('+91 98xxxxxx10');
    expect(sent.body).not.toContain('9876543210');

    const pending = await t.call({ method: 'GET', url: PHONE_URL, headers: bearer(r.accessToken) });
    expect(pending.statusCode).toBe(200);
    expect(pending.json()).toEqual(challenge);

    const code = await codeFor('+919876543210');
    const wrong = await t.call({
      method: 'POST',
      url: `${PHONE_URL}/confirm`,
      headers: bearer(r.accessToken),
      payload: { code: code === '000000' ? '111111' : '000000' },
    });
    const err = expectError(wrong, 422, 'BUSINESS_RULE');
    expect(err).toMatchObject({ reason: 'INCORRECT_CODE', details: { attemptsLeft: 4 } });

    const ok = await t.call({
      method: 'POST',
      url: `${PHONE_URL}/confirm`,
      headers: bearer(r.accessToken),
      payload: { code },
    });
    expect(ok.statusCode).toBe(200);
    const user = UserDto.parse(ok.json());
    expect(user).toMatchObject({ phone: '+919876543210' });
    expect(user.phoneVerifiedAt).not.toBeNull();

    const none = await t.call({ method: 'GET', url: PHONE_URL, headers: bearer(r.accessToken) });
    expectError(none, 404, 'NOT_FOUND');

    const refreshed = AuthResult.parse(
      (
        await t.call({
          method: 'POST',
          url: '/auth/refresh',
          payload: { refreshToken: r.refreshToken },
        })
      ).json(),
    );
    expect(decodeJwt(refreshed.accessToken).pv).toBe(true);
    const me = await t.call({ method: 'GET', url: '/me', headers: bearer(refreshed.accessToken) });
    expect(UserDto.parse(me.json()).phoneVerifiedAt).toBe(user.phoneVerifiedAt);
  });

  it('409 PHONE_IN_USE for a number another account verified', async () => {
    const a = await register();
    const b = await register();
    const phone = '+919812345601';
    await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(a.accessToken),
      payload: { phone },
    });
    await t.call({
      method: 'POST',
      url: `${PHONE_URL}/confirm`,
      headers: bearer(a.accessToken),
      payload: { code: await codeFor(phone) },
    });
    const res = await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(b.accessToken),
      payload: { phone },
    });
    const err = expectError(res, 409, 'CONFLICT');
    expect(err.reason).toBe('PHONE_IN_USE');
    expect(res.body).not.toContain(a.user.id);
    expect(res.body).not.toContain(a.user.email);
  });

  it('429 RESEND_COOLDOWN with Retry-After for a second request within a minute', async () => {
    const r = await register();
    const payload = { phone: '+919812345602' };
    const first = await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(r.accessToken),
      payload,
    });
    expect(first.statusCode).toBe(202);
    const second = await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(r.accessToken),
      payload,
    });
    expect(expectError(second, 429, 'RATE_LIMITED').reason).toBe('RESEND_COOLDOWN');
    expect(Number(second.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('POST .../resend sends a new code to the pending number (202), 422 without one', async () => {
    const r = await register();
    const none = await t.call({
      method: 'POST',
      url: `${PHONE_URL}/resend`,
      headers: bearer(r.accessToken),
    });
    expect(expectError(none, 422, 'BUSINESS_RULE').reason).toBe('NO_PENDING_CODE');
    const phone = '+919812345606';
    await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(r.accessToken),
      payload: { phone },
    });
    const early = await t.call({
      method: 'POST',
      url: `${PHONE_URL}/resend`,
      headers: bearer(r.accessToken),
    });
    expect(expectError(early, 429, 'RATE_LIMITED').reason).toBe('RESEND_COOLDOWN');
    expect(Number(early.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('erasure (DELETE /me) clears the verification', async () => {
    const r = await register();
    const phone = '+919812345603';
    await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(r.accessToken),
      payload: { phone },
    });
    await t.call({
      method: 'POST',
      url: `${PHONE_URL}/confirm`,
      headers: bearer(r.accessToken),
      payload: { code: await codeFor(phone) },
    });
    const del = await t.call({
      method: 'DELETE',
      url: '/me',
      headers: bearer(r.accessToken),
      payload: { password: PASSWORD },
    });
    expect(del.statusCode).toBe(202);
    const [row] = await t.db.select().from(users).where(eq(users.id, r.user.id));
    expect(row).toMatchObject({ phone: null, phoneVerifiedAt: null });
  });

  it('the dev SMS outbox answers loopback callers only, even when X-Forwarded-For claims loopback', async () => {
    const r = await register();
    const phone = '+919812345604';
    await t.call({
      method: 'POST',
      url: PHONE_URL,
      headers: bearer(r.accessToken),
      payload: { phone },
    });
    expect((await devCode(phone, '203.0.113.9')).statusCode).toBe(404);
    const spoofed = await t.app.inject({
      method: 'GET',
      url: `/dev/sms-outbox/latest?phone=${encodeURIComponent(phone)}`,
      remoteAddress: '203.0.113.9',
      headers: { 'x-forwarded-for': '127.0.0.1' },
    });
    expect(spoofed.statusCode).toBe(404);
    expect((await devCode(phone, '::1')).statusCode).toBe(200);
    expect((await devCode('+919812349999')).statusCode).toBe(404);
  });

  it('never returns a sent code in any API response (only the loopback dev outbox has it)', () => {
    expect(sentCodes.length).toBeGreaterThan(2);
    for (const body of t.bodies) {
      for (const code of sentCodes) expect(body).not.toContain(`"${code}"`);
    }
  });
});

describe('phone verification in production composition', () => {
  let prod: TestApp;
  beforeAll(async () => {
    prod = await createTestApp({ nodeEnv: 'production' });
  });
  afterAll(async () => prod.close());

  it('has no dev outbox route and answers 503 SMS_UNAVAILABLE (no provider configured)', async () => {
    const reg = await prod.call({
      method: 'POST',
      url: '/auth/register',
      payload: newUser(),
    });
    const r = AuthResult.parse(reg.json());
    const res = await prod.call({
      method: 'POST',
      url: '/me/phone/verification',
      headers: bearer(r.accessToken),
      payload: { phone: '+919812345605' },
    });
    expect(expectError(res, 503, 'UPSTREAM_UNAVAILABLE').reason).toBe('SMS_UNAVAILABLE');
    const dev = await prod.app.inject({
      method: 'GET',
      url: '/dev/sms-outbox/latest?phone=%2B919812345605',
      remoteAddress: '127.0.0.1',
    });
    expect(dev.statusCode).toBe(404);
  });
});

describe('response hygiene (runs last)', () => {
  it('never returns a password hash or password field in any response body', () => {
    expect(t.bodies.length).toBeGreaterThan(40);
    for (const body of t.bodies) {
      expect(body).not.toMatch(/\$argon2/);
      expect(body).not.toMatch(/password_?hash/i);
      expect(body).not.toMatch(/"password(Hash)?"\s*:/);
    }
  });
});
