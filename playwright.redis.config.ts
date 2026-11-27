import { defineConfig } from '@playwright/test';
import production from './playwright.production.config';
export default defineConfig({
  ...production,
  testMatch: 'multiplayer.spec.ts',
  workers: 1,
  use: { ...production.use, baseURL: 'http://127.0.0.1:3200' },
  projects: production.projects?.map((project) => ({
    ...project,
    name: 'redis-cluster-chromium',
  })),
  webServer: [
    {
      command: 'node scripts/test-api.mjs --production --replicas=2',
      url: 'http://127.0.0.1:3001/health',
      reuseExistingServer: false,
      timeout: 45000,
    },
    {
      command: 'node scripts/start-web.mjs --hostname 127.0.0.1 --port 3100',
      url: 'http://127.0.0.1:3100',
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: 'node scripts/test-web-proxy.mjs',
      url: 'http://127.0.0.1:3200',
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
