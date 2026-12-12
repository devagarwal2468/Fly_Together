import { describe, expect, it } from 'vitest';
import { clientIpFrom, forwardedForHeader, parseProxyHops } from '@/lib/server/client-ip';

const h = (xff?: string) => new Headers(xff === undefined ? {} : { 'x-forwarded-for': xff });

describe('clientIpFrom', () => {
  it('direct (0 hops): uses the address Next filled in from the socket', () => {
    expect(clientIpFrom(h('203.0.113.7'), 0)).toBe('203.0.113.7');
  });

  it('1 trusted proxy: takes the entry that proxy appended, ignoring client-spoofed ones', () => {
    // nginx `proxy_add_x_forwarded_for`: "<whatever the client sent>, <real client>"
    expect(clientIpFrom(h('6.6.6.6, 1.1.1.1, 198.51.100.4'), 1)).toBe('198.51.100.4');
  });

  it('2 trusted proxies (CDN + LB): the client is second from the right', () => {
    expect(clientIpFrom(h('6.6.6.6, 198.51.100.4, 10.0.0.5'), 2)).toBe('198.51.100.4');
  });

  it('accepts IPv6 and strips spaces', () => {
    expect(clientIpFrom(h(' 2001:db8::1 '), 1)).toBe('2001:db8::1');
  });

  it('returns undefined when the chain is shorter than the configured hops', () => {
    expect(clientIpFrom(h('198.51.100.4'), 2)).toBeUndefined();
  });

  it.each([undefined, '', 'not-an-ip', '1.2.3.4:5678', '<script>', '999.1.1.1'])(
    'returns undefined for unusable header %s',
    (v) => {
      expect(clientIpFrom(h(v), 1)).toBeUndefined();
    },
  );
});

describe('forwardedForHeader', () => {
  it('builds a single-entry header so the gateway sees exactly one client hop', () => {
    expect(forwardedForHeader(h('6.6.6.6, 198.51.100.4'), 1)).toEqual({
      'x-forwarded-for': '198.51.100.4',
    });
  });
  it('sends nothing when no client address is known', () => {
    expect(forwardedForHeader(h(), 1)).toEqual({});
  });
});

describe('parseProxyHops', () => {
  it.each([
    [undefined, 0],
    ['', 0],
    ['0', 0],
    ['2', 2],
  ])('%s -> %s', (v, want) => {
    expect(parseProxyHops(v)).toBe(want);
  });
  it.each(['-1', '1.5', 'two', '11'])('refuses %s', (v) => {
    expect(() => parseProxyHops(v)).toThrow(/WEB_TRUSTED_PROXY_HOPS/);
  });
});
