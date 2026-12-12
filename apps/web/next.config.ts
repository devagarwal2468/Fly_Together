import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Self-contained server bundle for the Docker image (apps/web/Dockerfile).
  output: 'standalone',
  // Monorepo: trace workspace packages (@ft/domain, @ft/contracts) from the repo root.
  outputFileTracingRoot: repoRoot,
  // Workspace packages ship TypeScript sources.
  transpilePackages: ['@ft/domain', '@ft/contracts'],
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    // Only import the icons and Radix parts that are used.
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  turbopack: {
    root: repoRoot,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
