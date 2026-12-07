import { defineConfig } from 'cypress';
import lumyn from 'cypress-lumyn-reporter';

export default defineConfig({
  video: false,
  screenshotOnRunFailure: true,
  retries: { runMode: 2, openMode: 0 },
  // The demo app is shared with the Playwright demo.
  fileServerFolder: '../shop-app',
  e2e: {
    supportFile: 'cypress/support/e2e.js',
    setupNodeEvents(on, config) {
      return lumyn(on, config, { reportTitle: 'Lumyn Shop — E2E' });
    },
  },
});
