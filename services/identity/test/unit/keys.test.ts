import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { calculateJwkThumbprint } from 'jose';
import { createLocalVerifier, createTokenIssuer } from '@ft/platform';
import { loadSigningKeys } from '../../src/keys';

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});
function tempDir() {
  const d = mkdtempSync(path.join(tmpdir(), 'identity-keys-'));
  dirs.push(d);
  return d;
}
const pem = () =>
  generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

describe('signing keys', () => {
  it('loads a configured PEM and publishes an RFC 7638 kid with alg EdDSA and use sig', async () => {
    const keys = await loadSigningKeys({ pem: pem(), nodeEnv: 'production', dataDir: tempDir() });
    const { kty, crv, x } = keys.publicJwk;
    expect(kty).toBe('OKP');
    expect(crv).toBe('Ed25519');
    expect(keys.publicJwk.alg).toBe('EdDSA');
    expect(keys.publicJwk.use).toBe('sig');
    expect(keys.publicJwk.d).toBeUndefined();
    expect(keys.kid).toBe(await calculateJwkThumbprint({ kty: kty!, crv: crv!, x: x! }));
    expect(keys.publicJwk.kid).toBe(keys.kid);
    expect(keys.jwks).toEqual({ keys: [keys.publicJwk] });
  });

  it('signs tokens that verify with the published public key', async () => {
    const keys = await loadSigningKeys({ pem: pem(), nodeEnv: 'production', dataDir: tempDir() });
    const issuer = createTokenIssuer({
      privateKey: keys.privateKey,
      kid: keys.kid,
      ttlSeconds: 60,
    });
    const { token } = await issuer.issue({ sub: 'u1', role: 'USER', name: 'Asha' });
    expect(await createLocalVerifier(keys.publicKey)(token)).toMatchObject({ sub: 'u1' });
  });

  it('refuses to generate a key in production', async () => {
    await expect(loadSigningKeys({ nodeEnv: 'production', dataDir: tempDir() })).rejects.toThrow(
      /JWT_PRIVATE_KEY/,
    );
  });

  it('generates and persists a dev key with 0600 permissions, then reuses it', async () => {
    const dir = tempDir();
    const first = await loadSigningKeys({ nodeEnv: 'development', dataDir: dir });
    const file = path.join(dir, 'identity-keys', 'ed25519.pem');
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8')).toContain('BEGIN PRIVATE KEY');
    const second = await loadSigningKeys({ nodeEnv: 'development', dataDir: dir });
    expect(second.kid).toBe(first.kid);
  });
});
