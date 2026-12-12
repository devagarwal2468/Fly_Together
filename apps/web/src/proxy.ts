import { NextResponse, type NextRequest } from 'next/server';
import { PATHNAME_HEADER } from '@/lib/pathname-header';
import { forwardedForHeader } from '@/lib/server/client-ip';
import { refreshSession } from '@/lib/server/refresh';
import {
  clearedSessionCookieSpecs,
  COOKIE_NAMES,
  REFRESH_LEEWAY_SECONDS,
  SECURE_COOKIES,
  secondsUntilExpiry,
  sessionCookieSpecs,
  type CookieSpec,
} from '@/lib/server/session-config';

/**
 * Runs before every page request. It does two things and NO authorization:
 *  1. Security headers, including a per-request nonce CSP (Next applies the nonce to its scripts).
 *  2. Session upkeep: when the access token is missing or about to expire and a refresh token is
 *     present, it rotates the pair once and forwards the new access token to this render.
 * Pages, layouts and Server Actions verify the session and role themselves (CVE-2025-29927).
 */
/**
 * sha256 of React's fixed `requestAnimationFrame(function(){$RT=performance.now()});` snippet,
 * which is baked into prerendered shells without a nonce. Re-check after React upgrades: the
 * browser console names the expected hash if it changes.
 */
const REACT_SHELL_SCRIPT_HASH = 'sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs=';

export async function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const isDev = process.env.NODE_ENV === 'development';
  const csp = [
    `default-src 'self'`,
    // No 'strict-dynamic': with cacheComponents the prerendered static shell carries same-origin
    // <script src> tags built without a nonce, so 'self' must stay effective. Inline scripts
    // (the streamed RSC payload, bootstrap) still need the per-request nonce. The one inline
    // script React writes into the prerendered shell is allowed by its hash (see below).
    `script-src 'self' 'nonce-${nonce}' '${REACT_SHELL_SCRIPT_HASH}'${isDev ? ` 'unsafe-eval'` : ''}`,
    // Inline style attributes are used by Radix positioning and progress bars.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data:`,
    `font-src 'self'`,
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    // Only when the site is served over HTTPS (the same switch as Secure cookies). On a plain-http
    // LAN demo (SESSION_COOKIE_SECURE=false) it would upgrade the sign-in POST to https and hang.
    ...(SECURE_COOKIES ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  // Overwrites any client-supplied value; read by the bottom nav to hydrate consistently.
  requestHeaders.set(PATHNAME_HEADER, request.nextUrl.pathname);
  requestHeaders.set('content-security-policy', csp);
  // Never let a client-supplied internal header reach the app.
  requestHeaders.delete('x-middleware-subrequest');

  const setCookies: CookieSpec[] = [];
  const access = request.cookies.get(COOKIE_NAMES.access)?.value;
  const refresh = request.cookies.get(COOKIE_NAMES.refresh)?.value;
  const ttl = access ? secondsUntilExpiry(access) : null;
  if (refresh && (!access || (ttl !== null && ttl < REFRESH_LEEWAY_SECONDS))) {
    const outcome = await refreshSession(refresh, forwardedForHeader(request.headers));
    if (outcome.kind === 'ok') {
      setCookies.push(...sessionCookieSpecs(outcome.tokens));
      request.cookies.set(COOKIE_NAMES.access, outcome.tokens.accessToken);
      request.cookies.set(COOKIE_NAMES.refresh, outcome.tokens.refreshToken);
    } else if (outcome.kind === 'invalid') {
      setCookies.push(...clearedSessionCookieSpecs());
      request.cookies.delete(COOKIE_NAMES.access);
      request.cookies.delete(COOKIE_NAMES.refresh);
    }
    requestHeaders.set('cookie', request.cookies.toString());
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  for (const c of setCookies) response.cookies.set(c);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!api/|_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
