import { defineConfig, devices } from '@playwright/test';

/**
 * Opens a generated report the way people do: by double click, straight from disk (`file://`), in every browser
 * engine. Run it with `pnpm test:ui` after `pnpm build` (it tests the built report, `dist/report-template.html`).
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: { locale: 'en-US', colorScheme: 'light' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
