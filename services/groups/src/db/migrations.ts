import { fileURLToPath } from 'node:url';

/**
 * Generated SQL migrations live in services/groups/drizzle. Both src/db/*.ts (dev, tests) and the
 * bundled dist/main.js resolve it relative to their own location.
 */
export const MIGRATIONS_FOLDER = fileURLToPath(
  new URL(import.meta.url.includes('/dist/') ? '../drizzle' : '../../drizzle', import.meta.url),
);
