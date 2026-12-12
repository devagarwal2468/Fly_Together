import { hash, verify, type Algorithm } from '@node-rs/argon2';

/** Hashing behind an interface so service tests can use a fast fake. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** Never throws: a malformed stored hash simply does not match. */
  verify(passwordHash: string, password: string): Promise<boolean>;
}

/**
 * Algorithm.Argon2id is an ambient const enum (not exported at runtime), so the value is inlined.
 * The unit test asserts the produced hashes really are argon2id.
 */
const ARGON2ID = 2 as Algorithm.Argon2id;

/** OWASP Password Storage Cheat Sheet baseline for argon2id. */
export const ARGON2_PARAMS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function createArgon2Hasher(): PasswordHasher {
  return {
    hash: (password) => hash(password, { algorithm: ARGON2ID, ...ARGON2_PARAMS }),
    async verify(passwordHash, password) {
      try {
        return await verify(passwordHash, password);
      } catch {
        return false;
      }
    },
  };
}
