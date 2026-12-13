import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const webSrc = fileURLToPath(new URL('./apps/web/src', import.meta.url));

export default defineConfig({
  test: {
    // On GitHub Actions, our own annotations reporter replaces the built-in one, which drops
    // errors whose stack has no frame in our code (database driver errors, for example).
    ...(process.env.GITHUB_ACTIONS === 'true'
      ? { reporters: ['default', './tests/reporters/github-annotations.ts'] }
      : {}),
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
            'tests/reporters/**/*.test.ts',
            'tests/support/**/*.test.ts',
            'tests/deploy/**/*.test.ts',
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
