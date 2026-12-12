import { fileURLToPath } from 'node:url';
import { createTestDb } from '@ft/platform/testing';
import { schema } from '../../src/db/schema';

export const MIGRATIONS = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** In-memory PGlite with the service's real, committed migrations applied. */
export function migratedTestDb() {
  return createTestDb(schema, { migrationsFolder: MIGRATIONS });
}
