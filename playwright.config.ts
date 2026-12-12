import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, defineConfig, devices, webkit, type Project } from '@playwright/test';

const isCI = !!process.env.CI;

// A fresh embedded database per run, created once in the main process; workers inherit the env.
process.env.PGLITE_DIR ??= mkdtempSync(join(tmpdir(), 'flytogether-e2e-'));

/** Browsers Playwright downloaded (CI installs Chromium, Firefox and WebKit; locally some may be missing). */
function installed(browser: { executablePath(): string }): boolean {
  try {
    return existsSync(browser.executablePath());
  } catch {
    return false;
  }
}

/** A system Google Chrome (Playwright's `chrome` channel) is used when no bundled Chromium exists. */
const SYSTEM_CHROME = ['/usr/bin/google-chrome', '/opt/google/chrome/chrome'].some((p) =>
  existsSync(p),
);

const projects: Project[] = [{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }];
if (installed(chromium)) {
  projects.push({ name: 'chromium', use: { ...devices['Desktop Chrome'] } });
  // Most Indian users are on Android phones: run the journeys at a phone viewport too.
  projects.push({ name: 'mobile-chromium', use: { ...devices['Pixel 7'] } });
} else if (SYSTEM_CHROME) {
  projects.push({ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } });
  projects.push({ name: 'mobile-chrome', use: { ...devices['Pixel 7'], channel: 'chrome' } });
}
if (installed(webkit)) projects.push({ name: 'webkit', use: { ...devices['Desktop Safari'] } });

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
    env: {
      PGLITE_DIR: process.env.PGLITE_DIR,
      // Every journey in every browser registers from 127.0.0.1; the production default (10/min per
      // IP) would answer 429 part-way through a multi-browser run.
      AUTH_RATE_LIMIT_MAX: '1000',
    },
    // dev.mjs puts each service in its own process group and stops them on SIGTERM;
    // Playwright's default SIGKILL would leave them running.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
