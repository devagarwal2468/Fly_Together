import { safeNextPath } from './safe-path';

/**
 * Link to the phone verification step (F6). `next` is where the person returns afterwards; it
 * goes through safeNextPath, so only same-site paths survive (no open redirect).
 */
export function verifyPhoneHref(next: string, opts: { change?: boolean } = {}): string {
  const q = new URLSearchParams({ next: safeNextPath(next) });
  if (opts.change) q.set('change', '1');
  return `/verify-phone?${q.toString()}`;
}

/** Whole seconds until `iso` (rounded up, never negative); null while the clock is unknown. */
export function secondsUntil(iso: string, now: Date | null): number | null {
  if (!now) return null;
  const ms = new Date(iso).getTime() - now.getTime();
  if (Number.isNaN(ms) || ms <= 0) return 0;
  return Math.ceil(ms / 1000);
}

/** "42 s" under a minute, "2:05" from a minute up. */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
