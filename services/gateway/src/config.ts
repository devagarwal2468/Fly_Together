import { z } from 'zod';
import { ConfigError, baseConfigSchema, csv, isPlaceholderSecret, secret } from '@ft/platform';

const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'must be an http(s) URL');

const PROXY_ENTRY = /^(loopback|linklocal|uniquelocal|[0-9a-f:.]+(\/\d{1,3})?)$/i;

/**
 * "false" (default), "true" (trust every hop: only when nothing but the load balancer can reach
 * the gateway), or a comma-separated list of proxy addresses / CIDRs / proxy-addr presets.
 * Hop counts are refused on purpose: Fastify 5 fails closed and treats a numeric trustProxy as
 * "trust nothing", so a hop count would silently disable forwarding.
 */
const trustProxy = z
  .string()
  .default('false')
  .transform((v, ctx): boolean | string => {
    if (v === 'true') return true;
    if (v === 'false') return false;
    const entries = v.split(',').map((x) => x.trim());
    if (/^\d+$/.test(v) || entries.some((e) => !PROXY_ENTRY.test(e) || /^\d+$/.test(e))) {
      ctx.addIssue({
        code: 'custom',
        message: 'use true, false or trusted proxy addresses/CIDRs (hop counts are not supported)',
      });
      return z.NEVER;
    }
    return entries.join(',');
  });

export const gatewayConfigSchema = baseConfigSchema
  // The gateway owns no data, so the database settings do not apply.
  .omit({ DATABASE_URL: true, PGLITE_DIR: true })
  .extend({
    SERVICE_NAME: z.string().min(1).default('gateway'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4000),
    IDENTITY_URL: httpUrl,
    GROUPS_URL: httpUrl,
    NOTIFICATIONS_URL: httpUrl,
    FLIGHTS_URL: httpUrl,
    JWKS_URL: httpUrl,
    CORS_ORIGINS: csv,
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    TRUST_PROXY: trustProxy,
    UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(10_000),
    /**
     * Shared rate-limit store. Unset: counters live in this process, which is right for one
     * replica only. With several gateway replicas set it, or each replica grants the full budget.
     */
    REDIS_URL: z
      .string()
      .regex(/^rediss?:\/\/\S+$/, 'must be a redis:// or rediss:// URL')
      .optional(),
    /**
     * Shared with the web server (its EDGE_PROXY_SECRET). Requests that carry it may name the
     * visitor's address in x-ft-client-ip (see services/edge-client.ts). Needed when the web
     * server has no fixed address to list in TRUST_PROXY, e.g. on Vercel.
     */
    EDGE_PROXY_SECRET: secret(32).optional(),
  })
  .superRefine((c, ctx) => {
    if (c.EDGE_PROXY_SECRET !== undefined && isPlaceholderSecret(c.EDGE_PROXY_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['EDGE_PROXY_SECRET'],
        message: 'is a placeholder; generate one with: openssl rand -base64 48',
      });
    }
    if (c.NODE_ENV === 'production' && c.TRUST_PROXY === true) {
      // With "trust every hop" Fastify takes the left-most X-Forwarded-For entry, which the
      // client controls, so per-IP rate limits could be bypassed by spoofing it.
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: 'list the load balancer addresses/CIDRs instead of true in production',
      });
    }
    if (c.NODE_ENV === 'production' && c.CORS_ORIGINS.includes('*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'wildcard origin is not allowed in production',
      });
    }
  });

export type GatewayConfig = z.infer<typeof gatewayConfigSchema>;

export function loadGatewayConfig(
  env: Record<string, string | undefined> = process.env,
): GatewayConfig {
  const parsed = gatewayConfigSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new ConfigError(`Invalid configuration:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
