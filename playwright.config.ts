import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  outputDir: 'test-results',
  fullyParallel: true,
  use: { baseURL: 'http://127.0.0.1:4178' },
  projects: [
    {
      name: 'chromium',
      testDir: './packages/ui-svelte/test/browser',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'webkit',
      testDir: './packages/ui-svelte/test/browser',
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'offline-pack',
      testDir: './packages/offline-pack/test/browser',
      use: devices['Desktop Chrome'],
    },
  ],
  webServer: {
    command: 'pnpm exec vite --config packages/ui-svelte/test/browser/vite.config.ts',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
  },
});
