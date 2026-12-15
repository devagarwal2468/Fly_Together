export type UpstreamName = 'identity' | 'groups' | 'notifications' | 'flights';

export interface ResolvedRoute {
  upstream: UpstreamName;
  /** Path to request on the upstream (always one of the fixed rewrites below). */
  path: string;
}

type Match = 'exact' | 'tree' | 'children';
interface Rule {
  match: Match;
  /** Public path under /api. */
  from: string;
  upstream: UpstreamName;
  /** Replacement for `from` on the upstream; default: `from` without the /api prefix. */
  to?: string;
}

/**
 * The complete public surface. Anything not listed (including every /internal path) is a 404.
 * exact: only that path; tree: the path and anything below it; children: only paths below it.
 */
const RULES: readonly Rule[] = [
  { match: 'children', from: '/api/auth', upstream: 'identity' },
  { match: 'exact', from: '/api/me', upstream: 'identity' },
  { match: 'tree', from: '/api/me/consents', upstream: 'identity' },
  // F6 phone verification: GET (pending code), POST (send code), POST .../confirm.
  { match: 'tree', from: '/api/me/phone/verification', upstream: 'identity' },
  { match: 'tree', from: '/api/admin/users', upstream: 'identity' },
  { match: 'exact', from: '/api/admin/identity-stats', upstream: 'identity', to: '/admin/stats' },
  { match: 'exact', from: '/api/.well-known/jwks.json', upstream: 'identity' },
  { match: 'tree', from: '/api/groups', upstream: 'groups' },
  { match: 'tree', from: '/api/me/groups', upstream: 'groups' },
  { match: 'tree', from: '/api/me/bookings', upstream: 'groups' },
  { match: 'children', from: '/api/bookings', upstream: 'groups' },
  { match: 'tree', from: '/api/admin/groups', upstream: 'groups' },
  { match: 'tree', from: '/api/admin/bookings', upstream: 'groups' },
  { match: 'exact', from: '/api/admin/group-stats', upstream: 'groups', to: '/admin/stats' },
  { match: 'tree', from: '/api/notifications', upstream: 'notifications' },
  // Public reference data: airport type-ahead and flight connections (read-only, no sign-in).
  { match: 'children', from: '/api/airports', upstream: 'flights' },
  { match: 'children', from: '/api/flights', upstream: 'flights' },
];

function matches(rule: Rule, path: string): boolean {
  const below = path.startsWith(`${rule.from}/`) && path.length > rule.from.length + 1;
  if (rule.match === 'exact') return path === rule.from;
  if (rule.match === 'children') return below;
  return path === rule.from || below;
}

/** Maps a public pathname (no query string) to its upstream and rewritten path, or null. */
export function resolveRoute(pathname: string): ResolvedRoute | null {
  const rule = RULES.find((r) => matches(r, pathname));
  if (!rule) return null;
  const to = rule.to ?? rule.from.slice('/api'.length);
  return { upstream: rule.upstream, path: to + pathname.slice(rule.from.length) };
}

/**
 * Path-confusion guard: encoded dots/slashes/backslashes (also double-encoded), NUL,
 * literal backslashes and dot segments are rejected before routing. Only the path is
 * checked; the query string is opaque data.
 */
export function hasUnsafePath(url: string): boolean {
  const end = url.search(/[?#]/);
  const path = end === -1 ? url : url.slice(0, end);
  if (/%(25)*(2e|2f|5c|00)/i.test(path)) return true;
  if (path.includes('\\')) return true;
  return path.split('/').some((seg) => seg === '.' || seg === '..');
}
