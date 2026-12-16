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
});
