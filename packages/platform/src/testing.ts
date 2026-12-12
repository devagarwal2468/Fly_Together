import { pino } from 'pino';
import type { Logger } from './logger';
import { openDatabase, type Database } from './db';

export function silentLogger(): Logger {
  return pino({ level: 'silent' });
}

/**
 * In-memory PostgreSQL (PGlite) for tests. Pass migrationsFolder to apply real migrations;
 * otherwise the given drizzle tables are created with drizzle-kit's push.
 */
export async function createTestDb(
  schema: Record<string, unknown>,
  opts: { migrationsFolder?: string } = {},
): Promise<{ db: Database; close: () => Promise<void> }> {
  const handle = await openDatabase({ serviceName: 'test', pgliteDir: 'memory://' });
  if (opts.migrationsFolder) {
    await handle.migrate(opts.migrationsFolder);
  } else {
    const { pushSchema } = await import('drizzle-kit/api');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { apply } = await pushSchema(schema, handle.db as any);
    await apply();
  }
  return { db: handle.db, close: handle.close };
}
