# @lumyn/webdriverio

WebdriverIO adapter for [Lumyn](../lumyn/README.md), a test report that tells you **why** a test failed. The report
is a single HTML file you open with a double click, no server needed. The Cypress, Playwright, Jest and Vitest
adapters produce the same report, and reports from different frameworks can be merged into one.

> This adapter is new and not published yet.

What you get:

- the release verdict first (a traffic light and a health score), then the run in numbers: passed, flaky, failed,
  skipped and todo tests, each counted once, the pass rate and the duration;
- errors with the code around the failing line and `Expected / Received` values;
- the reason behind each failure in plain words (assertion, application error, timeout…);
- history between runs, a likely cause for each failure, a "Copy for AI" button and a summary of the run to export
  as PDF or CSV, all described in the [`@lumyn/core` README](../lumyn/README.md);
- the steps of each test as you wrote them (`$`, `setValue`, `click`, each `expect`), with the hook they ran in and
  the one that failed;
- a screenshot of the page for every failed attempt;
- a replay of the page for every failed attempt: the report plays back what happened in the browser, in step with
  the timeline;
- the console errors and warnings of your application, its uncaught exceptions and its `fetch`/XHR requests
  (method, URL, status and time, never headers or bodies), in the same timeline as the steps;
- retries shown as attempts, with flaky tests detected automatically;
- severity, owner, description, links to issues, parameters, epic, feature and story, custom steps and attachments,
  through an optional API;
- `@tags` in suite and test titles;
- support for JavaScript and TypeScript specs;
- WCAG 2.2 AA contrast and full keyboard use (see [Accessibility](../lumyn/README.md#accessibility)).

## Install

```bash
npm i -D @lumyn/webdriverio
```

```js
// wdio.conf.js
export const config = {
  // ...
  services: [['@lumyn/webdriverio', { reportTitle: 'My App E2E Tests' }]],
};
```

Run `npx wdio run wdio.conf.js` and the report is written to `lumyn-report/index.html`, next to the config file.
Share the whole `lumyn-report` folder, not only the HTML file.

The service is the only entry you need. It cleans the previous results when the run starts, adds the Lumyn
reporter to every worker and generates the report when the run ends. Your other reporters keep working.

### Retries and flaky tests

Both kinds of retry of WebdriverIO show up as attempts of the same test, and a test that fails and then passes is
marked as flaky:

```js
export const config = {
  mochaOpts: { retries: 2 }, // each failed test runs again
  specFileRetries: 1, // a spec file with a failure runs again, in a new session
};
```

When a spec file runs again, a test that failed the first time keeps that attempt. A test that passed both times
is shown once.

### Several browsers

With more than one entry in `capabilities`, each browser gets its own results in the same report, and the test
list can be filtered by browser.

## Steps, metadata and attachments (optional)

The commands of a test become its steps with no setup. To group them, describe the test or attach data, import the
API in your specs:

```ts
import { lumyn } from '@lumyn/webdriverio/api';

it('calculates the cart total', async () => {
  lumyn.meta({
    severity: 'critical', // blocker | critical | normal | minor | trivial
    owner: 'Ana Souza',
    description: 'The total must be the sum of every item.',
    issue: 'https://jira.example.com/browse/SHOP-12',
    epic: 'Shop',
    feature: 'Cart',
    story: 'Totals',
    parameters: { products: ['Notebook', 'Pen'] },
  });

  await lumyn.step('add the products', async () => {
    await $('button[data-name="Notebook"]').click();
    await $('button[data-name="Pen"]').click();
  });

  lumyn.attach('cart', { items: 2 }); // objects are saved as JSON
  await expect($('#cart-total')).toHaveText('25.40');
});
```

What is typed into a password field (`setValue` and `addValue` on an `<input type="password">`) is shown as
`••••••`, never as the text.

## Console and requests

They come from WebDriver BiDi events, which WebdriverIO turns on by default where the browser has them. Checked on
Chrome, Edge and Firefox. In a session without BiDi (`'wdio:enforceWebDriverClassic': true`, or a browser or cloud
grid that lacks it) the report is the same without the console, the requests and the replay.

Requests to an API (`fetch` and XHR) are always listed. Pages, scripts, styles and images are listed only when
they fail, and a load cancelled by a navigation is not a failure.

## Replay

The page of each test is recorded with [rrweb](https://github.com/rrweb-io/rrweb) and the recording of a failed
attempt is kept, so the report can play it back: you see the page change as the steps run, and a click on a step
jumps to that moment. Passwords are masked in the recording. Set `replay: 'always'` to keep the recording of every
attempt, or `replay: false` to record nothing.

Recording adds about 10 ms to each test in our measurements; the rest of what Lumyn collects costs nothing that
can be measured. It needs WebDriver BiDi, like the console and the requests. Two limits: only the tab the session starts with is
recorded (a window opened with `browser.newWindow()` is not), and a page with a Content Security Policy that
blocks scripts from the browser's automation may not be recorded.

## Options

| Option                | Default                               | What it does                                                                                                                                                                     |
| --------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resultsDir`          | `lumyn-results`                       | Where raw results go (one JSON per spec file, plus attachments)                                                                                                                  |
| `reportDir`           | `lumyn-report`                        | Where the HTML report is written                                                                                                                                                 |
| `reportTitle`         | `Lumyn Test Report`                   | Title shown in the report                                                                                                                                                        |
| `cleanResults`        | `true`                                | Deletes previous results when the run starts                                                                                                                                     |
| `generateReport`      | `true`                                | Builds the HTML report when the run ends                                                                                                                                         |
| `environment`         |                                       | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                                                                                              |
| `screenshotOnFailure` | `true`                                | Takes a screenshot of the page when a test fails, one per failed attempt                                                                                                         |
| `replay`              | `'on-failure'`                        | Which attempts keep the recording of the page: `'on-failure'`, `'always'` or `false`                                                                                             |
| `history`             | `{ path: '.lumyn/history.json' }`     | History between runs (trends, flaky score). `{ storage: 'git' }` keeps it in your repository, `false` turns it off. See [History](../lumyn/README.md#history)                    |
| `gates`               | `{ greenScore: 95, yellowScore: 80 }` | Rules of the traffic light at the top of the report. `false` hides it. See [Health score and quality gates](../lumyn/README.md#health-score-and-quality-gates)                   |
| `quarantine`          | `lumyn.quarantine.json`               | File that lists the tests in quarantine: they run, but don't count in the health score or the traffic light. `false` ignores it. See [Quarantine](../lumyn/README.md#quarantine) |

Paths are relative to the folder of the WebdriverIO config file.

## Notes

- Requires WebdriverIO 10 or later and Node 22 or later. WebdriverIO itself asks for a recent release of each Node
  line (22.23.4, 24.22.1 or 26.12.1 at the time of writing).
- Tested with the Mocha framework. Jasmine and Cucumber are not tested yet.
- `it.skip`, a test inside `describe.skip` and a test without a body are shown as left out on purpose.
- A failing `before` or `beforeEach` hook fails the tests it stopped, as WebdriverIO reports them. A failing
  `afterEach` or `after` hook fails the test it ran for.
- A spec file that cannot be loaded (a failing import, a syntax error) is listed with a note. WebdriverIO prints the
  cause in its own output.
- A multiremote session is reported without a browser name.
- Commands that run at the same time (`Promise.all`) may show up as one step: the adapter follows one command at a
  time.
- Text passed to `browser.keys()` is shown as typed, whatever field has the focus.
- The package is ESM only, like WebdriverIO 10.
