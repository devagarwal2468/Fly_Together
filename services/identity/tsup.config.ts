import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  outDir: 'dist',
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // Workspace packages ship TypeScript source, so they are bundled in; every other
  // node_modules import (pg, pglite, argon2's native binding, pino...) stays external.
  noExternal: [/^@ft\//],
  skipNodeModulesBundle: true,
});
