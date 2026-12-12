import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createIpHasher } from '../../src/services/ip-hash';

describe('consent ip hash', () => {
  const a = createIpHasher('k'.repeat(32));
  it('is a stable 64-char hex keyed digest', () => {
    expect(a('203.0.113.7')).toMatch(/^[0-9a-f]{64}$/);
    expect(a('203.0.113.7')).toBe(a('203.0.113.7'));
    expect(a('203.0.113.8')).not.toBe(a('203.0.113.7'));
  });
  it('is keyed: not a plain sha256 of the IP, and differs per secret', () => {
    const plain = createHash('sha256').update('203.0.113.7').digest('hex');
    expect(a('203.0.113.7')).not.toBe(plain);
    expect(createIpHasher('z'.repeat(32))('203.0.113.7')).not.toBe(a('203.0.113.7'));
  });
  it('returns null for an empty address', () => {
    expect(a('')).toBeNull();
  });
});
