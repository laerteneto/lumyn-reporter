// The WebdriverIO adapter with the Cucumber framework: each scenario is a test of the report, and its Gherkin
// steps are the steps. The bigger demo, in ../webdriverio-demo, uses Mocha.
export const config = {
  runner: 'local',
  specs: ['./features/**/*.feature'],
  capabilities: [{ browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new'] } }],
  logLevel: 'warn',
  waitforTimeout: 2000,
  framework: 'cucumber',
  // A failed scenario runs once more, so the report shows attempts and the flaky scenario.
  cucumberOpts: { require: ['./features/steps/*.js'], timeout: 30000, retry: 1 },
  reporters: ['spec'],
  services: [
    [
      '@lumyn/webdriverio',
      {
        reportTitle: 'Lumyn Shop: WebdriverIO with Cucumber',
        environment: { 'App version': '1.0.0', 'Test server': 'local file' },
      },
    ],
  ],
};
