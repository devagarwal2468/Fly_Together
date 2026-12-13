import { describe, expect, it } from 'vitest';
import { upstreamRequestHeaders } from '../../src/services/upstream-headers';

const hostile = {
  host: 'upstream.internal:4002',
  'content-type': 'application/json',
  'content-length': '17',
  authorization: 'Bearer abc',
  'idempotency-key': 'idem-1',
  accept: 'application/json',
  'user-agent': 'vitest',
  cookie: 'session=secret',
  'x-ft-signature': 't=1,v1=00',
  'x-middleware-subrequest': 'middleware',
  'x-user-id': 'admin',
  'x-user-role': 'ADMIN',
  'x-internal-token': 'x',
  'x-forwarded-for': '6.6.6.6',
  'x-forwarded-host': 'evil.example',
  'x-forwarded-proto': 'https',
  'x-real-ip': '6.6.6.6',
  forwarded: 'for=6.6.6.6',
  'proxy-authorization': 'Basic x',
};

const req = (over: Partial<Parameters<typeof upstreamRequestHeaders>[0]> = {}) => ({
  id: 'req-1',
  ips: ['10.0.0.5'],
  protocol: 'http' as const,
  host: 'api.flytogether.example',
  ...over,
});

describe('upstreamRequestHeaders', () => {
  it('forwards only the allowlisted headers plus a request id', () => {
    const h = upstreamRequestHeaders(req(), hostile, { trustProxy: false });
    expect(h).toEqual({
      host: 'upstream.internal:4002',
      'content-type': 'application/json',
      'content-length': '17',
      authorization: 'Bearer abc',
      'idempotency-key': 'idem-1',
      accept: 'application/json',
      'user-agent': 'vitest',
      'x-request-id': 'req-1',
      'x-forwarded-for': '10.0.0.5',
    });
  });

  it.each([
    'x-ft-signature',
    'x-middleware-subrequest',
    'x-user-id',
    'x-user-role',
    'x-internal-token',
    'x-forwarded-host',
    'x-forwarded-proto',
    'x-real-ip',
    'forwarded',
    'cookie',
    'proxy-authorization',
  ])('strips %s', (name) => {
    expect(upstreamRequestHeaders(req(), hostile, { trustProxy: false })).not.toHaveProperty(name);
  });

  it('without TRUST_PROXY ignores the client x-forwarded-for and uses the socket address', () => {
    const h = upstreamRequestHeaders(req({ ips: ['10.0.0.5'] }), hostile, { trustProxy: false });
    expect(h['x-forwarded-for']).toBe('10.0.0.5');
  });

  it('with TRUST_PROXY sets x-forwarded-* only from what Fastify computed', () => {
    // req.ips is closest-first: [socket, ...trusted hops]; X-Forwarded-For is client-first.
    const h = upstreamRequestHeaders(
      req({ ips: ['10.0.0.5', '203.0.113.7'], protocol: 'https' }),
      hostile,
      { trustProxy: true },
    );
    expect(h['x-forwarded-for']).toBe('203.0.113.7, 10.0.0.5');
    expect(h['x-forwarded-proto']).toBe('https');
    expect(h['x-forwarded-host']).toBe('api.flytogether.example');
  });

  it('ignores non-string header values', () => {
    const h = upstreamRequestHeaders(
      req(),
      { accept: ['a', 'b'] as unknown as string },
      { trustProxy: false },
    );
    expect(h).not.toHaveProperty('accept');
  });
  it('puts the visitor our web server vouches for first, and never forwards the edge headers', () => {
    const h = upstreamRequestHeaders(
      req({ ips: ['10.0.0.5'], edgeClient: '203.0.113.7' }),
      { ...hostile, 'x-ft-edge-auth': 'secret', 'x-ft-client-ip': '203.0.113.7' },
      { trustProxy: false },
    );
    expect(h['x-forwarded-for']).toBe('203.0.113.7, 10.0.0.5');
    expect(h).not.toHaveProperty('x-ft-edge-auth');
    expect(h).not.toHaveProperty('x-ft-client-ip');
  });
});
