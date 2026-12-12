import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, defineConfig, devices, type Project } from '@playwright/test';

const isCI = !!process.env.CI;

// A fresh embedded database per run, created once in the main process; workers inherit the env.
process.env.PGLITE_DIR ??= mkdtempSync(join(tmpdir(), 'flytogether-e2e-'));

/** Chromium is installed in CI only; locally the suite runs on Firefox. */
function chromiumInstalled(): boolean {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

const projects: Project[] = [{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }];
if (chromiumInstalled()) projects.push({ name: 'chromium', use: { ...devices['Desktop Chrome'] } });

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'on-first-retry',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects,
  webServer: {
    // The whole stack (identity, groups, notifications, gateway, web) with dev defaults.
    command: 'npm run dev',
    cwd: import.meta.dirname,
    url: 'http://localhost:3000/api/health',
    reuseExistingServer: !isCI,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
    env: { PGLITE_DIR: process.env.PGLITE_DIR },
    // dev.mjs puts each service in its own process group and stops them on SIGTERM;
    // Playwright's default SIGKILL would leave them running.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
