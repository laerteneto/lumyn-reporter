// The browser of the run: chrome (default), edge or firefox. CI runs the demo once per browser.
/** @type {Record<string, object>} */
const BROWSERS = {
  chrome: { browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new'] } },
  // On the Linux runners of CI Edge exits at once inside its sandbox ("Chrome instance exited"), so it runs
  // without it there. The demo only opens a file of this repository.
  edge: {
    browserName: 'MicrosoftEdge',
    'ms:edgeOptions': { args: ['--headless=new', ...(process.env.CI ? ['--no-sandbox'] : [])] },
  },
  firefox: { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless'] } },
};
const browser = BROWSERS[process.env.LUMYN_DEMO_BROWSER ?? 'chrome'];
if (!browser) throw new Error(`Unknown LUMYN_DEMO_BROWSER: ${process.env.LUMYN_DEMO_BROWSER}`);

export const config = {
  runner: 'local',
  specs: ['./tests/**/*.spec.{js,ts}'],
  maxInstances: 3,
  capabilities: [browser],
  logLevel: 'warn',
  waitforTimeout: 2000,
  framework: 'mocha',
  // Every failed test runs up to three times, so the report shows attempts and the flaky test.
  mochaOpts: { ui: 'bdd', timeout: 30000, retries: 2 },
  reporters: ['spec'],
  services: [
    [
      '@lumyn/webdriverio',
      {
        reportTitle: 'Lumyn Shop: WebdriverIO',
        environment: { 'App version': '1.0.0', 'Test server': 'local file' },
      },
    ],
  ],
};
