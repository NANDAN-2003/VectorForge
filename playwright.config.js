import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  reporter: 'list',
  timeout: 45000,
  retries: 0,
  globalSetup: './e2e/globalSetup.mjs',
  use: {
    baseURL: 'http://localhost:5174',
    headless: true,
    ...(process.env.CI ? {} : { channel: 'chrome' }),
    acceptDownloads: true,
  },
});
