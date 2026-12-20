import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

// The browser of the run: chrome (default), edge, firefox or safari. CI runs the demo once per browser.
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
  // Safari has no headless mode, and safaridriver needs "Allow remote automation" turned on (macOS only).
  safari: { browserName: 'safari' },
};
const name = process.env.LUMYN_DEMO_BROWSER ?? 'chrome';
const browser = BROWSERS[name];
if (!browser) throw new Error(`Unknown LUMYN_DEMO_BROWSER: ${process.env.LUMYN_DEMO_BROWSER}`);

// Safari does not open a file from disk in a session it is automated in, so for it the shop is served over HTTP.
/** @type {import('node:http').Server | undefined} */
let server;
const serveShop = () =>
  new Promise((resolve) => {
    const page = readFileSync(new URL('../shop-app/index.html', import.meta.url));
    const shop = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    });
    shop.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (shop.address());
      // The workers start later and inherit the environment (see `tests/app.ts`).
      process.env.LUMYN_DEMO_APP_URL = `http://127.0.0.1:${port}/index.html`;
      server = shop;
      resolve(undefined);
    });
  });

export const config = {
  runner: 'local',
  onPrepare: () => (name === 'safari' ? serveShop() : undefined),
  onComplete: () => void server?.close(),
  specs: ['./tests/**/*.spec.{js,ts}'],
  // safaridriver runs one session at a time.
  maxInstances: name === 'safari' ? 1 : 3,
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
        // LUMYN_DEMO_VIDEO=1 also records a video of each failed attempt (Chrome and Edge need ffmpeg).
        ...(process.env.LUMYN_DEMO_VIDEO ? { video: 'on-failure' } : {}),
      },
    ],
  ],
};
