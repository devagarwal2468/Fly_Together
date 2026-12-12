import { z } from 'zod';

/** Settings every service understands. Services extend this with their own keys. */
export const baseConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SERVICE_NAME: z.string().min(1),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** postgres://... in staging/production. When absent (dev only) an embedded PGlite database is used. */
  DATABASE_URL: z.string().url().optional(),
  /** Directory for the embedded PGlite database in local development. */
  PGLITE_DIR: z.string().default('.data'),
});

export type BaseConfig = z.infer<typeof baseConfigSchema>;

export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function loadConfig<S extends z.ZodType<BaseConfig>>(
  schema: S,
  env: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new ConfigError(`Invalid configuration:\n${lines.join('\n')}`);
  }
  const cfg = parsed.data as BaseConfig;
  if (cfg.NODE_ENV === 'production' && !cfg.DATABASE_URL) {
    throw new ConfigError('Invalid configuration:\n  - DATABASE_URL: required in production');
  }
  return parsed.data;
}

/** A secret string that must be long enough to resist brute force. */
export const secret = (minLength = 32) =>
  z.string().min(minLength, `must be at least ${minLength} characters`);

/** Comma-separated list helper for env vars. */
export const csv = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );
