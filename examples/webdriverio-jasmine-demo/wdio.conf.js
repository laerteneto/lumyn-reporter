// The WebdriverIO adapter with the Jasmine framework. The bigger demo, in ../webdriverio-demo, uses Mocha.
export const config = {
  runner: 'local',
  specs: ['./specs/**/*.spec.js'],
  capabilities: [{ browserName: 'chrome', 'goog:chromeOptions': { args: ['--headless=new'] } }],
  logLevel: 'warn',
  waitforTimeout: 2000,
  framework: 'jasmine',
  jasmineOpts: { defaultTimeoutInterval: 30000 },
  reporters: ['spec'],
  services: [
    [
      '@lumyn/webdriverio',
      {
        reportTitle: 'Lumyn Shop: WebdriverIO with Jasmine',
        environment: { 'App version': '1.0.0', 'Test server': 'local file' },
      },
    ],
  ],
};
