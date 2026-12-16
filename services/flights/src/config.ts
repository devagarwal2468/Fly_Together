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
    /** Live fares (Google Flights via SerpApi). Optional: without it, fares say "not connected". */
    SERPAPI_API_KEY: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{20,128}$/, 'SERPAPI_API_KEY looks malformed')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    /** Fare answers are reused this long per route and date. */
    FARE_CACHE_MINUTES: z.coerce.number().int().min(1).max(1440).default(360),
    /** Most fare searches per day: the free plan has 250 a month. */
    FARE_DAILY_LIMIT: z.coerce.number().int().min(0).max(10_000).default(25),
    /** Searches always kept unused on the account. */
    FARE_SEARCH_RESERVE: z.coerce.number().int().min(0).max(10_000).default(10),
    /**
     * Optional file that keeps fetched fares and today's search count across restarts (public fare
     * data only, no keys). Unset: memory only.
     */
    FARE_CACHE_FILE: z.string().trim().min(1).optional(),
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
