import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  retries: 2,
  fullyParallel: true,
  reporter: [
    ['list'],
    [
      '@lumyn/playwright',
      {
        reportTitle: 'Lumyn Shop: Playwright',
        environment: { 'App version': '1.0.0', 'Test server': 'local file' },
      },
    ],
  ],
  use: {
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
