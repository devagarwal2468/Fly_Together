import 'server-only';
import { io } from 'next/cache';
import { cookies, headers as requestHeaders } from 'next/headers';
import type { z } from 'zod';
import { ErrorResponse } from '@ft/contracts';
import { forwardedForHeader } from '../client-ip';
import { refreshSession } from '../refresh';
import {
  clearedSessionCookieSpecs,
  COOKIE_NAMES,
  GATEWAY_URL,
  sessionCookieSpecs,
} from '../session-config';

/** Error shape returned to pages and actions. Never contains tokens or upstream stack traces. */
export interface ApiError {
  status: number;
  code: string;
  message: string;
  reason?: string;
  details?: unknown;
  requestId?: string;
}

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; error: ApiError };

type QueryValue = string | number | boolean | null | undefined;

export interface ApiRequest<T> {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Response schema; omitted for 204 endpoints. */
  schema?: z.ZodType<T>;
  /** 'required' fails fast without a cookie; 'optional' sends the token when present. */
  auth?: 'none' | 'optional' | 'required';
  idempotencyKey?: string;
  /**
   * Server Actions may refresh an expired session and retry once (they can set cookies).
   * Rendering cannot set cookies, so proxy.ts refreshes ahead of time instead.
   */
  canRefresh?: boolean;
  timeoutMs?: number;
}

export const UNAVAILABLE: ApiError = {
  status: 503,
  code: 'UPSTREAM_UNAVAILABLE',
  message: 'The FlyTogether service is not reachable right now.',
};

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = new URL(`${GATEWAY_URL}${path}`);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  return url.toString();
}

async function send(
  url: string,
  req: ApiRequest<unknown>,
  token: string | undefined,
): Promise<Response | null> {
  // The gateway rate-limits per client IP; without this every visitor would share the web server's.
  const headers: Record<string, string> = {
    accept: 'application/json',
    ...forwardedForHeader(await requestHeaders()),
  };
  if (req.body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (req.idempotencyKey) headers['idempotency-key'] = req.idempotencyKey;
  try {
    return await fetch(url, {
      method: req.method ?? 'GET',
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(req.timeoutMs ?? 8000),
    });
  } catch {
    return null;
  }
}

async function readError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error body */
  }
  const parsed = ErrorResponse.safeParse(body);
  if (parsed.success) {
    const e = parsed.data.error;
    return {
      status: res.status,
      code: e.code,
      message: e.message,
      reason: e.reason,
      details: e.details,
      requestId: e.requestId,
    };
  }
  // Some error bodies carry an unknown code; keep the message but not the raw payload.
  const loose = body as {
    error?: { code?: unknown; message?: unknown; requestId?: unknown };
  } | null;
  return {
    status: res.status,
    code:
      typeof loose?.error?.code === 'string'
        ? loose.error.code
        : res.status >= 500
          ? 'INTERNAL'
          : 'ERROR',
    message:
      typeof loose?.error?.message === 'string'
        ? loose.error.message
        : res.status >= 500
          ? 'Something went wrong on our side.'
          : 'The request could not be completed.',
    requestId: typeof loose?.error?.requestId === 'string' ? loose.error.requestId : undefined,
  };
}

/**
 * The only way the web app talks to the gateway. Server-side only: the browser never sees the
 * gateway URL or tokens. Every response body is validated with zod before use.
 */
export async function api<T = undefined>(
  path: string,
  req: ApiRequest<T> = {},
): Promise<ApiResult<T>> {
  // Network I/O follows: never part of a prerendered shell (resolves at once at request time).
  await io();
  const url = buildUrl(path, req.query);
  let token: string | undefined;
  if (req.auth === 'optional' || req.auth === 'required') {
    token = (await cookies()).get(COOKIE_NAMES.access)?.value;
    if (!token && req.auth === 'required' && !req.canRefresh) {
      return {
        ok: false,
        error: { status: 401, code: 'UNAUTHENTICATED', message: 'Please sign in.' },
      };
    }
  }

  let res = token || req.auth !== 'required' ? await send(url, req, token) : null;
  const needsRefresh = req.canRefresh && req.auth !== 'none' && (!token || res?.status === 401);
  if (needsRefresh) {
    const refreshed = await refreshFromCookie();
    if (refreshed) res = await send(url, req, refreshed);
    else if (!token)
      return {
        ok: false,
        error: { status: 401, code: 'UNAUTHENTICATED', message: 'Please sign in.' },
      };
  }

  if (!res) return { ok: false, error: UNAVAILABLE };
  if (!res.ok) return { ok: false, error: await readError(res) };
  if (res.status === 204 || !req.schema)
    return { ok: true, status: res.status, data: undefined as T };

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return {
      ok: false,
      error: { ...UNAVAILABLE, status: 502, message: 'Unexpected response from the service.' },
    };
  }
  const parsed = req.schema.safeParse(json);
  if (!parsed.success) {
    console.error(
      `[api] ${req.method ?? 'GET'} ${path}: response failed validation`,
      parsed.error.issues.slice(0, 5),
    );
    return {
      ok: false,
      error: {
        status: 502,
        code: 'INVALID_RESPONSE',
        message: 'Unexpected response from the service.',
      },
    };
  }
  return { ok: true, status: res.status, data: parsed.data };
}

/**
 * Uses the refresh cookie to obtain a new pair and stores it. Only callable from Server Actions.
 * Also used right after phone verification, so the new access token carries `pv` (F6).
 */
export async function refreshFromCookie(): Promise<string | null> {
  const jar = await cookies();
  const rt = jar.get(COOKIE_NAMES.refresh)?.value;
  if (!rt) return null;
  const outcome = await refreshSession(rt, forwardedForHeader(await requestHeaders()));
  if (outcome.kind === 'ok') {
    for (const c of sessionCookieSpecs(outcome.tokens)) jar.set(c);
    return outcome.tokens.accessToken;
  }
  if (outcome.kind === 'invalid') {
    for (const c of clearedSessionCookieSpecs()) jar.set(c);
  }
  return null;
}
