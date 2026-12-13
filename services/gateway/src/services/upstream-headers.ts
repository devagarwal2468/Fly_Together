/** Request headers a client may pass through to a service. Everything else is dropped. */
const FORWARDED = [
  'accept',
  'accept-language',
  'authorization',
  'content-length',
  'content-type',
  'idempotency-key',
  'if-none-match',
  'user-agent',
] as const;

export interface ProxiedRequestInfo {
  /** Gateway request id (validated incoming x-request-id or a new UUID). */
  id: string;
  /** Fastify's req.ips: socket address first, then hops it was configured to trust. */
  ips: readonly string[];
  /** Visitor address vouched for by our web server (EDGE_PROXY_SECRET); becomes the first hop. */
  edgeClient?: string | undefined;
  protocol: 'http' | 'https';
  host: string;
}

/**
 * Builds the upstream request headers from an allowlist (default deny). This strips, among
 * others: hop-by-hop headers, cookies, x-ft-signature (internal event auth), x-user-* and
 * x-internal-* (identity spoofing), x-middleware-subrequest (Next.js CVE-2025-29927) and every
 * client-supplied x-forwarded-* / forwarded / x-real-ip. Forwarding headers are re-created from
 * what Fastify computed under TRUST_PROXY, never copied from the client.
 */
export function upstreamRequestHeaders(
  req: ProxiedRequestInfo,
  incoming: Record<string, string | string[] | number | undefined>,
  opts: { trustProxy: boolean },
): Record<string, string> {
  const out: Record<string, string> = {};
  const host = incoming.host;
  if (typeof host === 'string') out.host = host; // reply-from sets this to the upstream host
  for (const name of FORWARDED) {
    const v = incoming[name];
    if (typeof v === 'string' || typeof v === 'number') out[name] = String(v);
  }
  out['x-request-id'] = req.id;
  const chain = [...req.ips].reverse();
  // Identity trusts the gateway's chain and takes its left-most entry as the client.
  out['x-forwarded-for'] = (req.edgeClient ? [req.edgeClient, ...chain] : chain).join(', ');
  if (opts.trustProxy) {
    out['x-forwarded-proto'] = req.protocol;
    out['x-forwarded-host'] = req.host;
  }
  return out;
}
