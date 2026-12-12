import { z } from 'zod';
import { ConfigError, baseConfigSchema, csv } from '@ft/platform';

const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'must be an http(s) URL');

/** "true" / "false" / hop count, the forms Fastify's trustProxy accepts that we allow. */
const trustProxy = z
  .string()
  .default('false')
  .transform((v, ctx) => {
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (/^\d{1,2}$/.test(v)) return Number(v);
    ctx.addIssue({ code: 'custom', message: 'use true, false or a hop count' });
    return z.NEVER;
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
    JWKS_URL: httpUrl,
    CORS_ORIGINS: csv,
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    TRUST_PROXY: trustProxy,
    UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(10_000),
  })
  .superRefine((c, ctx) => {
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
