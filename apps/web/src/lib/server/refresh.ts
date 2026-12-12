import { AuthResult } from '@ft/contracts';
import { GATEWAY_URL, type SessionTokens } from './session-config';

export type RefreshOutcome =
  | { kind: 'ok'; tokens: SessionTokens }
  | { kind: 'invalid' }
  | { kind: 'unavailable' };

/**
 * Refresh tokens rotate on every use and reuse revokes the whole family, so concurrent requests
 * holding the same refresh token must share one refresh call (single-instance dedupe).
 */
const inflight = new Map<string, Promise<RefreshOutcome>>();

async function doRefresh(
  refreshToken: string,
  extraHeaders: Record<string, string>,
): Promise<RefreshOutcome> {
  try {
    const res = await fetch(`${GATEWAY_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...extraHeaders },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 400 || res.status === 403) return { kind: 'invalid' };
    if (!res.ok) return { kind: 'unavailable' };
    const parsed = AuthResult.pick({
      accessToken: true,
      accessTokenExpiresAt: true,
      refreshToken: true,
      refreshTokenExpiresAt: true,
    }).safeParse(await res.json());
    return parsed.success ? { kind: 'ok', tokens: parsed.data } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** `extraHeaders` carries the client's X-Forwarded-For (see client-ip.ts). */
export function refreshSession(
  refreshToken: string,
  extraHeaders: Record<string, string> = {},
): Promise<RefreshOutcome> {
  const existing = inflight.get(refreshToken);
  if (existing) return existing;
  const p = doRefresh(refreshToken, extraHeaders).finally(() => {
    // Keep the settled result briefly so requests that raced the first one reuse it.
    setTimeout(() => inflight.delete(refreshToken), 10_000);
  });
  inflight.set(refreshToken, p);
  return p;
}
