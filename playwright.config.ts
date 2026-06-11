import { defineConfig } from '@playwright/test';

/**
 * E2E smoke suite: loads dist/ as an unpacked MV3 extension in Chromium's new
 * headless mode (which supports extensions). Run `npm run build` first —
 * test/e2e/extension.spec.ts asserts on the built artifact, not sources.
 */
export default defineConfig({
  testDir: 'test/e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  // The suite shares one persistent browser context; parallel workers would
  // race over the same extension profile.
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    trace: 'retain-on-failure',
  },
});
