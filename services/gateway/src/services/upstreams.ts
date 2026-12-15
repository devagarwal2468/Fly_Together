import type { GatewayConfig } from '../config';
import type { UpstreamName } from '../routes/route-table';

export type UpstreamMap = Readonly<Record<UpstreamName, string>>;

/** The only place upstream base URLs come from: fixed config, never the request. */
export function upstreamMap(config: GatewayConfig): UpstreamMap {
  const trim = (u: string) => u.replace(/\/+$/, '');
  return Object.freeze({
    identity: trim(config.IDENTITY_URL),
    groups: trim(config.GROUPS_URL),
    notifications: trim(config.NOTIFICATIONS_URL),
    flights: trim(config.FLIGHTS_URL),
  });
}

/** True when every upstream answers /health/live. */
export async function upstreamsLive(upstreams: UpstreamMap, timeoutMs = 2000): Promise<boolean> {
  const checks = Object.values(upstreams).map(async (base) => {
    try {
      const res = await fetch(`${base}/health/live`, { signal: AbortSignal.timeout(timeoutMs) });
      return res.ok;
    } catch {
      return false;
    }
  });
  return (await Promise.all(checks)).every(Boolean);
}

/**
 * Memoises an async health check for ttlMs and coalesces concurrent calls, so frequent
 * /health/ready probes (or a flood of them) cost at most one upstream round per TTL.
 */
export function cachedCheck(
  check: () => Promise<boolean>,
  ttlMs = 2000,
  now: () => number = Date.now,
): () => Promise<boolean> {
  let expiresAt = -Infinity;
  let last: Promise<boolean> | undefined;
  return () => {
    if (last && now() < expiresAt) return last;
    expiresAt = now() + ttlMs;
    last = check().catch(() => false);
    return last;
  };
}
