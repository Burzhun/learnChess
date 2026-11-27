import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 3,
  use: {
    baseURL: 'http://127.0.0.1:3000',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node scripts/test-api.mjs',
      url: 'http://127.0.0.1:3001/health',
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command: 'node scripts/dev.mjs --hostname 127.0.0.1',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
