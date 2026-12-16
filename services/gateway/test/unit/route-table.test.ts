import { describe, expect, it } from 'vitest';
import { hasUnsafePath, resolveRoute } from '../../src/routes/route-table';

describe('resolveRoute', () => {
  it.each([
    // identity
    ['/api/auth/login', 'identity', '/auth/login'],
    ['/api/auth/register', 'identity', '/auth/register'],
    ['/api/auth/refresh', 'identity', '/auth/refresh'],
    ['/api/me', 'identity', '/me'],
    ['/api/me/consents', 'identity', '/me/consents'],
    ['/api/me/consents/account/withdraw', 'identity', '/me/consents/account/withdraw'],
    ['/api/me/phone/verification', 'identity', '/me/phone/verification'],
    ['/api/me/phone/verification/confirm', 'identity', '/me/phone/verification/confirm'],
    ['/api/me/phone/verification/resend', 'identity', '/me/phone/verification/resend'],
    ['/api/admin/users', 'identity', '/admin/users'],
    ['/api/admin/users/42', 'identity', '/admin/users/42'],
    ['/api/admin/identity-stats', 'identity', '/admin/stats'],
    ['/api/.well-known/jwks.json', 'identity', '/.well-known/jwks.json'],
    // groups
    ['/api/groups', 'groups', '/groups'],
    ['/api/groups/search', 'groups', '/groups/search'],
    ['/api/groups/abc/join', 'groups', '/groups/abc/join'],
    ['/api/me/groups', 'groups', '/me/groups'],
    ['/api/me/bookings', 'groups', '/me/bookings'],
    ['/api/bookings/b1', 'groups', '/bookings/b1'],
    ['/api/admin/groups', 'groups', '/admin/groups'],
    ['/api/admin/groups/g1/quotes', 'groups', '/admin/groups/g1/quotes'],
    ['/api/admin/bookings', 'groups', '/admin/bookings'],
    ['/api/admin/group-stats', 'groups', '/admin/stats'],
    // notifications
    ['/api/notifications', 'notifications', '/notifications'],
    ['/api/notifications/read-all', 'notifications', '/notifications/read-all'],
    // flights
    ['/api/airports/search', 'flights', '/airports/search'],
    ['/api/airports/HYD', 'flights', '/airports/HYD'],
    ['/api/flights/search', 'flights', '/flights/search'],
    ['/api/flights/source', 'flights', '/flights/source'],
  ])('%s → %s %s', (path, upstream, rewritten) => {
    expect(resolveRoute(path)).toEqual({ upstream, path: rewritten });
  });

  it.each([
    '/internal/events',
    '/api/internal/events',
    '/api/admin/stats',
    '/api/admin/overview-x',
    '/api/groupsx',
    '/api/me/password',
    '/api/me/phone',
    '/api/me/phonebook',
    '/api/dev/sms-outbox/latest',
    '/dev/sms-outbox/latest',
    '/api/bookings',
    '/api/auth',
    '/api/unknown',
    '/api/airports',
    '/api/flights',
    '/api/flightsx/search',
    '/groups',
    '/api',
    '/',
  ])('does not route %s', (path) => {
    expect(resolveRoute(path)).toBeNull();
  });
});

describe('hasUnsafePath', () => {
  it.each([
    '/api/groups/%2e%2e/internal/events',
    '/api/groups/%2E%2E/x',
    '/api/groups/..%2finternal',
    '/api/groups/a%2Fb',
    '/api/groups/a%5cb',
    '/api/groups/%252e%252e/x',
    '/api/groups/../internal/events',
    '/api/groups/./x',
    '/api/groups\\..\\internal',
  ])('flags %s', (url) => {
    expect(hasUnsafePath(url)).toBe(true);
  });

  it.each([
    '/api/groups/0b9a8c1e-1111-4222-8333-444455556666',
    '/api/groups/search?from=BLR&to=DEL&date=2027-01-05',
    '/api/groups?q=%2e%2e', // encoded dots in the query string are just data
    '/api/groups/my%20group',
  ])('allows %s', (url) => {
    expect(hasUnsafePath(url)).toBe(false);
  });
});
