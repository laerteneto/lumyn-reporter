import { defineConfig } from 'cypress';
import lumyn, { composeOn } from 'cypress-lumyn-reporter';

export default defineConfig({
  video: false,
  screenshotOnRunFailure: true,
  retries: { runMode: 2, openMode: 0 },
  // The demo app is shared with the Playwright demo.
  fileServerFolder: '../shop-app',
  // Lets `cypress run --browser webkit` run the suite on WebKit (Safari's engine) via playwright-webkit.
  experimentalWebKitSupport: true,
  e2e: {
    supportFile: 'cypress/support/e2e.ts',
    setupNodeEvents(on, config) {
      // composeOn lets your own listeners and Lumyn's share the same events.
      on = composeOn(on);
      on('after:spec', (spec, results) => {
        console.log(`  [demo] ${spec.relative}: ${results?.stats?.failures ?? 0} failing`);
      });
      return lumyn(on, config, {
        reportTitle: 'Lumyn Shop: Cypress',
        environment: { 'App version': '1.0.0', 'Test server': 'local file' },
      });
    },
  },
});
