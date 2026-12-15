import { z } from 'zod';
import { ConfigError, baseConfigSchema } from '@ft/platform';

/**
 * The flights service is read-only and keeps its data in memory (the bundled airport catalogue and
 * DGCA schedule), so unlike the other services it needs no DATABASE_URL in production.
 */
export const flightsConfigSchema = baseConfigSchema
  .omit({ DATABASE_URL: true, PGLITE_DIR: true })
  .extend({
    SERVICE_NAME: z.string().min(1).default('flights'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4004),
    /** Search results kept in memory (they only change when the data files change). */
    SEARCH_CACHE_SIZE: z.coerce.number().int().min(0).max(100_000).default(2000),
    /** Browser/CDN cache lifetime for search answers, seconds. */
    PUBLIC_CACHE_SECONDS: z.coerce.number().int().min(0).max(86_400).default(3600),
  });

export type FlightsConfig = z.infer<typeof flightsConfigSchema>;

export function loadFlightsConfig(
  env: Record<string, string | undefined> = process.env,
): FlightsConfig {
  const parsed = flightsConfigSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new ConfigError(`Invalid configuration:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
