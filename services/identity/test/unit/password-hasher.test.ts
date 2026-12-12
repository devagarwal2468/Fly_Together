import { describe, expect, it } from 'vitest';
import { ARGON2_PARAMS, createArgon2Hasher } from '../../src/services/password-hasher';

describe('argon2id password hasher', () => {
  const hasher = createArgon2Hasher();

  it('uses the OWASP baseline parameters (m=19456 KiB, t=2, p=1)', () => {
    expect(ARGON2_PARAMS).toEqual({ memoryCost: 19456, timeCost: 2, parallelism: 1 });
  });

  it('produces argon2id PHC strings with those parameters and a random salt', async () => {
    const a = await hasher.hash('monsoon kites over the ghats');
    const b = await hasher.hash('monsoon kites over the ghats');
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const h = await hasher.hash('monsoon kites over the ghats');
    expect(await hasher.verify(h, 'monsoon kites over the ghats')).toBe(true);
    expect(await hasher.verify(h, 'monsoon kites over the ghatz')).toBe(false);
  });

  it('returns false instead of throwing on a malformed hash', async () => {
    expect(await hasher.verify('not-a-hash', 'whatever')).toBe(false);
  });
});
