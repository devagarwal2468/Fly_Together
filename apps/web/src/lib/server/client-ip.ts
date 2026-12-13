/**
 * The end user's IP address, forwarded to the gateway.
 *
 * The BFF calls the gateway from the server, so without this the gateway would see the web
 * server's address for every visitor: one rate-limit bucket and one login-throttle key for the
 * whole site. The gateway trusts the web server as a proxy (gateway TRUST_PROXY) and reads the
 * single X-Forwarded-For entry sent here.
 *
 * WEB_TRUSTED_PROXY_HOPS = how many reverse proxies in front of the web server append to
 * X-Forwarded-For (nginx `proxy_add_x_forwarded_for`, a cloud load balancer, ...).
 * - 0: nothing in front (development). Next.js fills X-Forwarded-For from the socket only when the
 *   request has none, so a client talking to Next directly could choose its own value. Production
 *   must run behind a proxy and set this to 1 or more (see docs/DEPLOYMENT_GUIDE.md).
 * - N >= 1: the client is the N-th entry from the right; anything further left was supplied by
 *   the client and is ignored.
 *
 * Kept free of `server-only` because proxy.ts is bundled separately from the React server graph.
 */

const MAX_HOPS = 10;

export function parseProxyHops(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > MAX_HOPS) {
    throw new Error(
      `WEB_TRUSTED_PROXY_HOPS must be an integer from 0 to ${MAX_HOPS}, got "${raw}"`,
    );
  }
  return n;
}

export const TRUSTED_PROXY_HOPS = parseProxyHops(process.env.WEB_TRUSTED_PROXY_HOPS);

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

function isIp(s: string): boolean {
  if (IPV4.test(s)) return true;
  if (!/^[0-9a-f:.]+$/i.test(s) || !s.includes(':')) return false;
  try {
    // The URL parser validates IPv6 literals (including IPv4-mapped forms).
    return new URL(`http://[${s}]/`).hostname.length > 2;
  } catch {
    return false;
  }
}

export function clientIpFrom(
  headers: Headers,
  hops: number = TRUSTED_PROXY_HOPS,
): string | undefined {
  const raw = headers.get('x-forwarded-for');
  if (!raw) return undefined;
  const chain = raw.split(',').map((s) => s.trim());
  const candidate = chain[chain.length - Math.max(hops, 1)];
  return candidate && isIp(candidate) ? candidate : undefined;
}

/** Headers to add to a gateway request: one X-Forwarded-For entry, or nothing. */
/**
 * EDGE_PROXY_SECRET (same value as the gateway's): lets the gateway believe the visitor address
 * when this web server has no fixed address for gateway TRUST_PROXY to list, e.g. on Vercel.
 * Sent only to the gateway, as x-ft-edge-auth with the address in x-ft-client-ip.
 */
export function parseEdgeSecret(raw: string | undefined): string | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (raw.length < 32 || /^(change-me|dev-only)/i.test(raw.trim())) {
    throw new Error('EDGE_PROXY_SECRET must be a random value of at least 32 characters');
  }
  return raw;
}

export const EDGE_PROXY_SECRET = parseEdgeSecret(process.env.EDGE_PROXY_SECRET);

export function forwardedForHeader(
  headers: Headers,
  hops: number = TRUSTED_PROXY_HOPS,
  edgeSecret: string | undefined = EDGE_PROXY_SECRET,
): Record<string, string> {
  const ip = clientIpFrom(headers, hops);
  if (!ip) return {};
  return edgeSecret
    ? { 'x-forwarded-for': ip, 'x-ft-edge-auth': edgeSecret, 'x-ft-client-ip': ip }
    : { 'x-forwarded-for': ip };
}
