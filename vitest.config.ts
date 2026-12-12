import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const webSrc = fileURLToPath(new URL('./apps/web/src', import.meta.url));

export default defineConfig({
  test: {
    projects: [
      {
        // `@/` is the web app's source alias (apps/web/tsconfig.json). Web component tests opt into
        // jsdom per file with a `// @vitest-environment jsdom` docblock.
        resolve: { alias: { '@/': `${webSrc}/` } },
        test: {
          name: 'unit',
          include: [
            'packages/*/test/*.test.ts',
            'services/*/test/unit/**/*.test.ts',
            'apps/web/test/unit/**/*.test.{ts,tsx}',
          ],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integration',
          include: [
            'packages/*/test/integration/**/*.test.ts',
            'services/*/test/integration/**/*.test.ts',
            'tests/integration/**/*.test.ts',
          ],
          environment: 'node',
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: { provider: 'v8', include: ['packages/*/src/**', 'services/*/src/**'] },
  },
});
