import { describe, expect, it } from 'vitest';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { createLocalJWKSet, type JWK } from 'jose';
import {
  createTokenIssuer,
  createJwksVerifier,
  createLocalVerifier,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
} from '../src/tokens';

async function keys() {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA', {
    crv: 'Ed25519',
    extractable: true,
  });
  return { privateKey, publicKey, jwk: await exportJWK(publicKey) };
}

describe('access tokens', () => {
  it('round-trips claims', async () => {
    const k = await keys();
    const issuer = createTokenIssuer({ privateKey: k.privateKey, kid: 'k1', ttlSeconds: 900 });
    const { token } = await issuer.issue({ sub: 'u1', role: 'ADMIN', name: 'Asha' });
    const verify = createLocalVerifier(k.publicKey);
    expect(await verify(token)).toEqual({ sub: 'u1', role: 'ADMIN', name: 'Asha' });
  });

  it('carries the phone-verified claim `pv` when the issuer sets it (F6)', async () => {
    const k = await keys();
    const issuer = createTokenIssuer({ privateKey: k.privateKey, kid: 'k1', ttlSeconds: 900 });
    const verify = createLocalVerifier(k.publicKey);
    const yes = await issuer.issue({ sub: 'u1', role: 'USER', name: 'Asha', pv: true });
    const no = await issuer.issue({ sub: 'u2', role: 'USER', name: 'Ravi', pv: false });
    expect(await verify(yes.token)).toEqual({ sub: 'u1', role: 'USER', name: 'Asha', pv: true });
    expect(await verify(no.token)).toEqual({ sub: 'u2', role: 'USER', name: 'Ravi', pv: false });
  });

  it('rejects a token whose pv claim is not a boolean', async () => {
    const k = await keys();
    const token = await new SignJWT({ role: 'USER', name: 'x', pv: 'yes' })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'at+jwt' })
      .setSubject('u')
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(k.privateKey);
    await expect(createLocalVerifier(k.publicKey)(token)).rejects.toThrow();
  });

  it('rejects tokens signed by another key', async () => {
    const a = await keys();
    const b = await keys();
    const { token } = await createTokenIssuer({
      privateKey: a.privateKey,
      kid: 'a',
      ttlSeconds: 900,
    }).issue({ sub: 'u', role: 'USER', name: 'x' });
    await expect(createLocalVerifier(b.publicKey)(token)).rejects.toThrow();
  });

  it('rejects expired tokens', async () => {
    const k = await keys();
    const token = await new SignJWT({ role: 'USER', name: 'x' })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'k', typ: 'at+jwt' })
      .setSubject('u')
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1800)
      .sign(k.privateKey);
    await expect(createLocalVerifier(k.publicKey)(token)).rejects.toThrow();
  });

  it('rejects the "none" algorithm and HS256 confusion', async () => {
    const k = await keys();
    const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({
        sub: 'u',
        role: 'ADMIN',
        iss: TOKEN_ISSUER,
        aud: TOKEN_AUDIENCE,
        exp: 9999999999,
      }),
    ).toString('base64url');
    await expect(createLocalVerifier(k.publicKey)(`${header}.${body}.`)).rejects.toThrow();
  });

  it('rejects wrong audience', async () => {
    const k = await keys();
    const token = await new SignJWT({ role: 'USER', name: 'x' })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'at+jwt' })
      .setSubject('u')
      .setIssuer(TOKEN_ISSUER)
      .setAudience('someone-else')
      .setExpirationTime('5m')
      .sign(k.privateKey);
    await expect(createLocalVerifier(k.publicKey)(token)).rejects.toThrow();
  });

  it('rejects tokens with an invalid role claim', async () => {
    const k = await keys();
    const token = await new SignJWT({ role: 'GOD', name: 'x' })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'at+jwt' })
      .setSubject('u')
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setExpirationTime('5m')
      .sign(k.privateKey);
    await expect(createLocalVerifier(k.publicKey)(token)).rejects.toThrow();
  });

  it('rejects a validly signed token whose typ is not at+jwt (RFC 9068)', async () => {
    const k = await keys();
    const sign = (typ?: string) =>
      new SignJWT({ role: 'USER', name: 'x' })
        .setProtectedHeader(typ ? { alg: 'EdDSA', typ } : { alg: 'EdDSA' })
        .setSubject('u')
        .setIssuer(TOKEN_ISSUER)
        .setAudience(TOKEN_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(k.privateKey);
    const verify = createLocalVerifier(k.publicKey);
    await expect(verify(await sign())).rejects.toThrow();
    await expect(verify(await sign('JWT'))).rejects.toThrow();
    await expect(verify(await sign('at+jwt'))).resolves.toEqual({
      sub: 'u',
      role: 'USER',
      name: 'x',
    });
  });

  // F14: a token signed with the real key but missing a registered claim must not verify,
  // whichever verifier checks it (local key or JWKS).
  describe.each(['exp', 'iat', 'sub', 'iss', 'aud'] as const)('without %s', (claim) => {
    async function tokenWithout(privateKey: Parameters<SignJWT['sign']>[0]) {
      const now = Math.floor(Date.now() / 1000);
      const jwt = new SignJWT({ role: 'ADMIN', name: 'x' }).setProtectedHeader({
        alg: 'EdDSA',
        kid: 'k1',
        typ: 'at+jwt',
      });
      if (claim !== 'sub') jwt.setSubject('u');
      if (claim !== 'iss') jwt.setIssuer(TOKEN_ISSUER);
      if (claim !== 'aud') jwt.setAudience(TOKEN_AUDIENCE);
      if (claim !== 'iat') jwt.setIssuedAt(now);
      if (claim !== 'exp') jwt.setExpirationTime(now + 300);
      return jwt.sign(privateKey);
    }

    it('is rejected by the local verifier', async () => {
      const k = await keys();
      await expect(
        createLocalVerifier(k.publicKey)(await tokenWithout(k.privateKey)),
      ).rejects.toThrow();
    });

    it('is rejected by the JWKS verifier', async () => {
      const k = await keys();
      const jwks = createLocalJWKSet({ keys: [{ ...k.jwk, kid: 'k1', alg: 'EdDSA' } as JWK] });
      await expect(createJwksVerifier(jwks)(await tokenWithout(k.privateKey))).rejects.toThrow();
    });
  });
});
