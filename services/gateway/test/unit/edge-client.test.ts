import { describe, expect, it } from 'vitest';
import { edgeClientResolver } from '../../src/services/edge-client';

const SECRET = 'a-test-edge-secret-that-is-at-least-32-chars';
const resolve = edgeClientResolver(SECRET);
const req = (headers: Record<string, string | string[] | undefined>) => ({ headers });

describe('edgeClientResolver', () => {
  it('returns the vouched-for address when the secret matches', () => {
    expect(resolve(req({ 'x-ft-edge-auth': SECRET, 'x-ft-client-ip': '203.0.113.7' }))).toBe(
      '203.0.113.7',
    );
    expect(resolve(req({ 'x-ft-edge-auth': SECRET, 'x-ft-client-ip': ' 2001:db8::1 ' }))).toBe(
      '2001:db8::1',
    );
  });

  it.each([
    ['a wrong secret', { 'x-ft-edge-auth': 'wrong', 'x-ft-client-ip': '203.0.113.7' }],
    ['a secret prefix', { 'x-ft-edge-auth': SECRET.slice(0, 31), 'x-ft-client-ip': '1.2.3.4' }],
    ['no secret', { 'x-ft-client-ip': '203.0.113.7' }],
    ['no address', { 'x-ft-edge-auth': SECRET }],
    ['a non-IP address', { 'x-ft-edge-auth': SECRET, 'x-ft-client-ip': 'evil.example' }],
    ['an address with port', { 'x-ft-edge-auth': SECRET, 'x-ft-client-ip': '1.2.3.4:80' }],
    ['repeated headers', { 'x-ft-edge-auth': [SECRET, SECRET], 'x-ft-client-ip': '1.2.3.4' }],
  ])('ignores %s', (_label, headers) => {
    expect(resolve(req(headers))).toBeUndefined();
  });

  it('ignores the headers entirely when no secret is configured', () => {
    const off = edgeClientResolver(undefined);
    expect(off(req({ 'x-ft-edge-auth': '', 'x-ft-client-ip': '203.0.113.7' }))).toBeUndefined();
    expect(off(req({ 'x-ft-edge-auth': SECRET, 'x-ft-client-ip': '1.2.3.4' }))).toBeUndefined();
  });
});
