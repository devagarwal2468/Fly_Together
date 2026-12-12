import { describe, expect, it } from 'vitest';
import { signPayload, verifySignature } from '../src/signing';

describe('HMAC event signatures', () => {
  const secret = 's'.repeat(32);
  const body = JSON.stringify({ hello: 'world' });
  const now = new Date('2026-12-12T10:00:00Z');

  it('verifies a valid signature', () => {
    const sig = signPayload(secret, body, now);
    expect(verifySignature(secret, body, sig, now)).toBe(true);
  });
  it('rejects a tampered body or wrong secret', () => {
    const sig = signPayload(secret, body, now);
    expect(verifySignature(secret, body + ' ', sig, now)).toBe(false);
    expect(verifySignature('t'.repeat(32), body, sig, now)).toBe(false);
  });
  it('rejects stale signatures (replay window 5 minutes)', () => {
    const sig = signPayload(secret, body, now);
    expect(verifySignature(secret, body, sig, new Date(now.getTime() + 6 * 60_000))).toBe(false);
  });
  it('rejects malformed headers', () => {
    expect(verifySignature(secret, body, 'garbage', now)).toBe(false);
    expect(verifySignature(secret, body, undefined, now)).toBe(false);
  });
});
