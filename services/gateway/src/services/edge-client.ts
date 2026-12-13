import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/**
 * The visitor's address, vouched for by our own web server (the BFF) with a shared secret.
 *
 * TRUST_PROXY works when the web server has a known address (compose network, VPC). A serverless
 * host such as Vercel calls the gateway from changing addresses on the public internet, so there
 * is no address to trust: every visitor would share the web server's rate-limit bucket and
 * identity's login-throttle key. With EDGE_PROXY_SECRET set on both sides the web server sends
 *
 *   x-ft-edge-auth: <secret>     x-ft-client-ip: <visitor address>
 *
 * and the gateway uses that address only when the secret matches (constant-time compare). A
 * client that sends these headers without the secret is treated like any other client: its
 * headers are ignored, and the upstream allowlist never forwards them.
 */
export const EDGE_AUTH_HEADER = 'x-ft-edge-auth';
export const EDGE_CLIENT_IP_HEADER = 'x-ft-client-ip';

type HeaderBag = Record<string, string | string[] | number | undefined>;

/** Returns the vouched-for visitor address, or undefined when the request does not carry one. */
export type EdgeClientResolver = (req: { headers: HeaderBag }) => string | undefined;

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

export function edgeClientResolver(secret: string | undefined): EdgeClientResolver {
  if (!secret) return () => undefined;
  const expected = digest(secret);
  return (req) => {
    const auth = req.headers[EDGE_AUTH_HEADER];
    const ip = req.headers[EDGE_CLIENT_IP_HEADER];
    if (typeof auth !== 'string' || typeof ip !== 'string') return undefined;
    // Comparing fixed-length digests keeps the comparison constant-time for any input length.
    if (!timingSafeEqual(digest(auth), expected)) return undefined;
    const address = ip.trim();
    return isIP(address) ? address : undefined;
  };
}
