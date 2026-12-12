import 'server-only';
import type { z } from 'zod';
import type { ApiError } from './api/client';
import type { ActionState } from '../actions/state';

/** First message per field from a zod error, keyed by the top-level path segment. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function textValues(form: FormData, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = form.get(k);
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

/** Maps a gateway error to a human message. Never echoes raw upstream payloads. */
export function errorState(error: ApiError, values?: Record<string, string>): ActionState {
  const base: ActionState = {
    status: 'error',
    values,
    reason: error.reason,
    requestId: error.requestId,
    at: Date.now(),
  };
  switch (error.code) {
    case 'UPSTREAM_UNAVAILABLE':
    case 'INVALID_RESPONSE':
      return {
        ...base,
        message: 'The service is not reachable right now. Please try again in a minute.',
      };
    case 'UNAUTHENTICATED':
      return { ...base, message: 'Your session has ended. Please sign in again.' };
    case 'FORBIDDEN':
      return { ...base, message: 'You do not have permission to do that.' };
    case 'RATE_LIMITED':
      return { ...base, message: 'Too many attempts. Please wait a few minutes and try again.' };
    case 'VALIDATION_FAILED':
      return {
        ...base,
        message: error.message || 'Some details need fixing.',
        fieldErrors: detailsToFieldErrors(error.details),
      };
    default:
      return { ...base, message: error.message || 'That did not work. Please try again.' };
  }
}

function detailsToFieldErrors(details: unknown): Record<string, string> | undefined {
  if (!Array.isArray(details)) return undefined;
  const out: Record<string, string> = {};
  for (const d of details as Array<{ path?: unknown; message?: unknown }>) {
    const path = Array.isArray(d?.path)
      ? d.path.join('.')
      : typeof d?.path === 'string'
        ? d.path
        : null;
    if (path && typeof d.message === 'string' && !out[path]) out[path] = d.message;
  }
  return Object.keys(out).length ? out : undefined;
}
