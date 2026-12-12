/**
 * Session cookie configuration shared by proxy.ts, Server Actions and the API client.
 * Kept free of `server-only` because proxy.ts is bundled separately from the React server graph.
 */

export const GATEWAY_URL = (process.env.GATEWAY_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');

/** Secure cookies in production; SESSION_COOKIE_SECURE=true|false overrides (e.g. http staging). */
export const SECURE_COOKIES =
  process.env.SESSION_COOKIE_SECURE != null
    ? process.env.SESSION_COOKIE_SECURE === 'true'
    : process.env.NODE_ENV === 'production';

/**
 * `__Host-` pins the access cookie to this exact host, Path=/ and Secure. The refresh cookie uses
 * `__Secure-`. Plain names in development, where cookies may travel over http.
 */
export const COOKIE_NAMES = SECURE_COOKIES
  ? { access: '__Host-ft_at', refresh: '__Secure-ft_rt' }
  : { access: 'ft_at', refresh: 'ft_rt' };

export interface CookieSpec {
  name: string;
  value: string;
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  expires: Date;
}

export interface SessionTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

function spec(name: string, value: string, expires: Date): CookieSpec {
  return {
    name,
    value,
    httpOnly: true,
    secure: SECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
    expires,
  };
}

/** Cookies that store a token pair. Expiry mirrors the token expiry reported by identity. */
export function sessionCookieSpecs(t: SessionTokens): [CookieSpec, CookieSpec] {
  const at = new Date(t.accessTokenExpiresAt);
  const rt = new Date(t.refreshTokenExpiresAt);
  const fallback = (d: Date, mins: number) =>
    Number.isNaN(d.getTime()) ? new Date(Date.now() + mins * 60_000) : d;
  return [
    spec(COOKIE_NAMES.access, t.accessToken, fallback(at, 10)),
    spec(COOKIE_NAMES.refresh, t.refreshToken, fallback(rt, 60 * 24 * 7)),
  ];
}

/** Seconds until a JWT's `exp`, read without verification. Only a refresh-timing hint, never auth. */
export function secondsUntilExpiry(jwt: string, nowMs = Date.now()): number | null {
  const part = jwt.split('.')[1];
  if (!part) return null;
  try {
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
    return typeof json.exp === 'number' ? json.exp - Math.floor(nowMs / 1000) : null;
  } catch {
    return null;
  }
}

/** Refresh this many seconds before the access token expires. */
export const REFRESH_LEEWAY_SECONDS = 60;

/**
 * Expired copies of both cookies. Deleting a `__Host-`/`__Secure-` cookie needs the same Secure and
 * Path attributes, so a bare delete(name) would be ignored by browsers.
 */
export function clearedSessionCookieSpecs(): [CookieSpec, CookieSpec] {
  const past = new Date(0);
  return [spec(COOKIE_NAMES.access, '', past), spec(COOKIE_NAMES.refresh, '', past)];
}
