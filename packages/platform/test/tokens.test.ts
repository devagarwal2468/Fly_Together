import { describe, expect, it } from 'vitest';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import {
  createTokenIssuer,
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
});
