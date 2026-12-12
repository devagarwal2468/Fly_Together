import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // Workspace packages export TypeScript sources, so they are bundled; npm deps stay external.
  noExternal: [/^@ft\//],
  // @ft/platform's index also exports its database helpers. The gateway has no database:
  // drizzle-orm is a real (statically imported) dependency, pg/PGlite are only dynamically
  // imported by openDatabase(), which the gateway never calls, so they are not installed.
  external: ['drizzle-orm', 'pg', '@electric-sql/pglite'],
});
