import 'server-only';
import { cache } from 'react';
import { redirect, notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { getMe } from './api/me';
import type { User } from './api/schemas';
import { COOKIE_NAMES } from './session-config';
import { safeNextPath } from '../safe-path';

export type Session =
  | { status: 'authenticated'; user: User }
  | { status: 'anonymous' }
  | { status: 'unavailable' };

/**
 * Verifies the session by asking the gateway who the token belongs to. Cached per request with
 * React cache(), so the header, layout and page share one /api/me call.
 */
export const getSession = cache(async (): Promise<Session> => {
  const token = (await cookies()).get(COOKIE_NAMES.access)?.value;
  if (!token) return { status: 'anonymous' };
  const me = await getMe();
  if (me.ok) return { status: 'authenticated', user: me.data };
  if (me.error.status === 401 || me.error.status === 403) return { status: 'anonymous' };
  return { status: 'unavailable' };
});

/** Page/layout guard. Redirects anonymous visitors to /login; returns null when unverifiable. */
export async function requireUser(nextPath: string): Promise<User | null> {
  const s = await getSession();
  if (s.status === 'anonymous') redirect(`/login?next=${encodeURIComponent(safeNextPath(nextPath))}`);
  return s.status === 'authenticated' ? s.user : null;
}

/**
 * Admin guard for pages and layouts. Authorization is enforced here (and again by the gateway and
 * services), never only in proxy.ts (CVE-2025-29927).
 */
export async function requireAdmin(nextPath: string): Promise<User | null> {
  const user = await requireUser(nextPath);
  if (user && user.role !== 'ADMIN') notFound();
  return user;
}
