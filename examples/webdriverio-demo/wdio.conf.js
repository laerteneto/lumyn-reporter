export const config = {
  runner: 'local',
  specs: ['./tests/**/*.spec.{js,ts}'],
  maxInstances: 3,
  capabilities: [{ browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new'] } }],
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
