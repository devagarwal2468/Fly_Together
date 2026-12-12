import { generateKeyPairSync } from 'node:crypto';
import { createTokenIssuer } from '@ft/platform';
import type { PasswordHasher } from '../../src/services/password-hasher';

/** Fast, deterministic stand-in for argon2 that records every verify call. */
export function fakeHasher() {
  const verifyCalls: string[] = [];
  const hasher: PasswordHasher & { verifyCalls: string[] } = {
    verifyCalls,
    async hash(password) {
      return `fake$${password}`;
    },
    async verify(passwordHash, password) {
      verifyCalls.push(passwordHash);
      return passwordHash === `fake$${password}`;
    },
  };
  return hasher;
}

/** A controllable clock starting at the real current time (so issued JWTs verify normally). */
export function fakeClock(start = new Date()) {
  let t = start.getTime();
  const clock = () => new Date(t);
  clock.advance = (ms: number) => {
    t += ms;
  };
  return clock;
}

export function testKeys() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privateKey, publicKey };
}

export function testIssuer(privateKey: ReturnType<typeof testKeys>['privateKey'], now: () => Date) {
  return createTokenIssuer({ privateKey, kid: 'test-kid', ttlSeconds: 900, now });
}

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
