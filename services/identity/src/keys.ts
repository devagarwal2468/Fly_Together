import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { calculateJwkThumbprint, exportJWK, type JWK } from 'jose';

export interface SigningKeys {
  privateKey: KeyObject;
  publicKey: KeyObject;
  /** RFC 7638 thumbprint of the public JWK. */
  kid: string;
  publicJwk: JWK;
  jwks: { keys: JWK[] };
}

/**
 * Resolves the Ed25519 signing key. A configured PEM always wins. Without one, production
 * refuses to start; development generates a key once and keeps it under
 * `<dataDir>/identity-keys/ed25519.pem` (0600) so tokens survive restarts.
 */
export async function loadSigningKeys(opts: {
  pem?: string | undefined;
  nodeEnv: 'development' | 'test' | 'production';
  dataDir: string;
}): Promise<SigningKeys> {
  let pem = opts.pem;
  if (!pem) {
    if (opts.nodeEnv === 'production') {
      throw new Error('JWT_PRIVATE_KEY is required in production');
    }
    pem = devKeyPem(opts.dataDir);
  }
  const privateKey = createPrivateKey({ key: pem, format: 'pem' });
  if (privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('JWT_PRIVATE_KEY must be an Ed25519 key');
  }
  const publicKey = createPublicKey(privateKey);
  const { kty, crv, x } = await exportJWK(publicKey);
  const base = { kty: kty!, crv: crv!, x: x! };
  const kid = await calculateJwkThumbprint(base, 'sha256');
  const publicJwk: JWK = { ...base, kid, alg: 'EdDSA', use: 'sig' };
  return { privateKey, publicKey, kid, publicJwk, jwks: { keys: [publicJwk] } };
}

function generatePem(): string {
  return generateKeyPairSync('ed25519')
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
}

function devKeyPem(dataDir: string): string {
  // In-memory databases are ephemeral; so is their key.
  if (dataDir === 'memory://') return generatePem();
  const dir = path.resolve(dataDir, 'identity-keys');
  const file = path.join(dir, 'ed25519.pem');
  if (existsSync(file)) return readFileSync(file, 'utf8');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const pem = generatePem();
  try {
    // 'wx' fails if another process created the file meanwhile; then use theirs.
    writeFileSync(file, pem, { mode: 0o600, flag: 'wx' });
    return pem;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return readFileSync(file, 'utf8');
    throw err;
  }
}
