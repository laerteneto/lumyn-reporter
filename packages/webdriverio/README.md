# @lumyn/webdriverio

WebdriverIO adapter for [Lumyn](../lumyn/README.md), a test report that tells you **why** a test failed. The report
is a single HTML file you open with a double click, no server needed. The Cypress, Playwright, Jest and Vitest
adapters produce the same report, and reports from different frameworks can be merged into one.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/overview-webdriverio.png)

What you get:

- the release verdict first (a traffic light and a health score), then the run in numbers: passed, flaky, failed and
  skipped tests, each counted once, the pass rate and the duration;
- errors with the code around the failing line and `Expected / Received` values;
- the reason behind each failure in plain words (assertion, application error, timeout…);
- history between runs, a likely cause for each failure, a "Copy for AI" button and a summary of the run to export
  as PDF or CSV, all described in the [`@lumyn/core` README](../lumyn/README.md);
- the steps of each test as you wrote them (`$`, `setValue`, `click`, each `expect`), with the hook they ran in, the
  URL of the page and the one that failed;
- a screenshot of the page for every failed attempt, and the screenshots your tests take themselves
  (`saveScreenshot`, `takeScreenshot`);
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

The adapter is checked on Chrome, Edge, Firefox and Safari. Safari's driver has no WebDriver BiDi yet, so there
the console, the requests, the replay and the video are collected another way, which sees a little less (see
[Without WebDriver BiDi](#without-webdriver-bidi)). Safari runs your tests in a real window, and loses keys and
clicks when another application takes the focus: leave the machine alone while it runs, or run it in CI.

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
    tms: 'https://testrail.example.com/cases/42',
    links: [{ type: 'link', url: 'https://wiki.example.com/cart', name: 'Cart rules' }],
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
  lumyn.attachFile('invoice', './downloads/invoice.pdf'); // any file: a PDF, a download, a HAR
  await expect($('#cart-total')).toHaveText('25.40');
});
```

`issue`, `tms` and `links` take full addresses (`https://…`). `lumyn.attachFile` copies the file when the test
ends, so it has to exist by then; a relative path starts at the folder the run was started from.

What is typed into a password field (`setValue` and `addValue` on an `<input type="password">`) is shown as
`••••••`, never as the text.

## Console and requests

They come from WebDriver BiDi events, which WebdriverIO turns on by default where the browser has them (Chrome,
Edge and Firefox).

### Without WebDriver BiDi

In a session without BiDi (Safari, `'wdio:enforceWebDriverClassic': true`, or a cloud grid that lacks it) no event
tells what happens in the page. There the adapter adds a small script to each page the test opens, which keeps
the console, the `fetch` and XHR requests and the recording for the replay, and reads it after each command of
your test. The report has the same parts, with these limits:

- What a page logs while it loads, before the script is there, is missed. The `fetch` and XHR requests of that
  time are listed, from the list the browser keeps, all as `GET` (that list does not say the method) and, in
  browsers that do not tell it, without a status. What happens between the last command on a page and the page
  going away (a click that leaves the page, for example) is missed too.
- `fetch` and XHR requests are listed, and the scripts, styles and images that fail to load once the script is
  there. A page that fails to load is not: the script cannot be added to it.
- `browser.mock()` is a WebdriverIO command that needs BiDi, so answers written by the test do not exist there.
- The video is made of a picture taken after each command, with ffmpeg: it shows the page step by step, not
  everything in between.
- Reading the page costs one more call to the browser for each command: about 1 ms in our measurements (300
  commands on Chrome with BiDi turned off took 1.3 s in place of 1.0 s).

Requests to an API (`fetch` and XHR) are always listed. Pages, scripts, styles and images are listed only when
they fail, and a load cancelled by a navigation is not a failure.

## Replay

The page of each test is recorded with [rrweb](https://github.com/rrweb-io/rrweb) and the recording of a failed
attempt is kept, so the report can play it back: you see the page change as the steps run, and a click on a step
jumps to that moment. Passwords are masked in the recording. Set `replay: 'always'` to keep the recording of every
attempt, or `replay: false` to record nothing.

Recording adds about 10 ms to each test in our measurements; the rest of what Lumyn collects costs nothing that
can be measured. Without WebDriver BiDi it is recorded another way (see
[Without WebDriver BiDi](#without-webdriver-bidi)). Two limits: only the tab the session starts with is
recorded (a window opened with `browser.newWindow()` is not; after `browser.reloadSession()` the new session is
recorded again), and a page with a Content Security Policy that
blocks scripts from the browser's automation may not be recorded.

## Video

```js
services: [['@lumyn/webdriverio', { video: 'on-failure' }]], // or 'always'
```

With `video`, each attempt is recorded and the report plays the video of the ones that failed (or of all, with
`'always'`). It is off by default.

How the video is made depends on the browser:

- **Firefox** records it itself, through the screencast of WebDriver BiDi. Nothing to install.
- **Chrome and Edge** cannot record yet (they answer that the command is not implemented), so the adapter takes a
  picture of the page five times a second while the attempt runs and [ffmpeg](https://ffmpeg.org) makes the video of
  them. `ffmpeg` has to be installed and on the `PATH`. Those pictures are taken while your test runs, so a run with
  `video` is slower there.
- **Safari**, and any session without WebDriver BiDi: a picture after each command of the test, joined by ffmpeg.

Without a screencast and without ffmpeg, the run goes on without videos and says so once. The replay needs
neither and shows the same moments. To add the video of another recorder, attach its
file with `lumyn.attachFile`.

## Mocha, Jasmine and Cucumber

The adapter needs no setting for the framework. With Mocha and Jasmine a test of the report is an `it`. Mocha's
retries (`mochaOpts.retries`, `this.retries()`) show up as attempts, each with its error. WebdriverIO's own retries
of one test (`it(title, fn, 2)`, or `it(title, fn, timeout, 2)` with Jasmine) show up as attempts too, and a test
that passes after one is flaky; WebdriverIO does not tell what failed in those, so they carry a note in place of
the error, and the steps and the replay of all of them are kept together.

With Cucumber a test of the report is a **scenario**, and its Gherkin steps are the steps: each one holds the
commands it ran, the step that failed is marked, and the ones skipped after it are shown as not run. Tags of the
feature and of the scenario (`@smoke`) become tags of the test. `cucumberOpts.retry` shows up as attempts. A step
with no definition fails its scenario with Cucumber's own message. Call `lumyn.meta`, `lumyn.step` and
`lumyn.attach` from your step definitions. The rows of a scenario outline have no line in the report, since their
titles are built at run time.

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
| `video`               | `false`                               | A video of each attempt, kept for the failed ones (`'on-failure'`) or all (`'always'`). Chrome and Edge need ffmpeg, see [Video](#video)                                         |
| `history`             | `{ path: '.lumyn/history.json' }`     | History between runs (trends, flaky score). `{ storage: 'git' }` keeps it in your repository, `false` turns it off. See [History](../lumyn/README.md#history)                    |
| `gates`               | `{ greenScore: 95, yellowScore: 80 }` | Rules of the traffic light at the top of the report. `false` hides it. See [Health score and quality gates](../lumyn/README.md#health-score-and-quality-gates)                   |
| `quarantine`          | `lumyn.quarantine.json`               | File that lists the tests in quarantine: they run, but don't count in the health score or the traffic light. `false` ignores it. See [Quarantine](../lumyn/README.md#quarantine) |

Paths are relative to the folder of the WebdriverIO config file.

## Notes

- Requires WebdriverIO 10 or later and Node 22 or later. WebdriverIO itself asks for a recent release of each Node
  line (22.23.4, 24.22.1 or 26.12.1 at the time of writing).
- Works with the three frameworks of WebdriverIO: Mocha, Jasmine and Cucumber (see
  [Mocha, Jasmine and Cucumber](#mocha-jasmine-and-cucumber)).
- `it.skip`, a test inside `describe.skip` and a test without a body are shown as left out on purpose. A test that
  leaves itself out while it runs (`this.skip()`) is shown the same way, with the steps it ran until then.
- Two tests of a suite with the same title are two tests in the report.
- Spec files run together in one worker (`specs: [['a.spec.js', 'b.spec.js']]`) are listed one by one.
- A Cucumber scenario whose `Before` or `After` hook fails is a failed scenario, with the error of the hook.
- An attempt keeps its first 2,000 steps.
- A failing `before` or `beforeEach` hook fails the test it ran for, with the error of the hook, and the tests it
  stopped are shown as not run, each naming the test that stopped it. (WebdriverIO's own reporters show all of them
  as failed.) A failing `afterEach` or `after` hook fails the test it ran for.
- An answer your test wrote with `browser.mock(url).respond(...)` is marked as written by the test, so a `500` you
  made up is not taken for a failure of the server.
- The line of each test is looked for in the text of the spec file, since Mocha does not give it: the line that
  declares a test (`it(`, `specify(`, `test(`) with that title between quotes. Tests with the same title get their
  lines in the order they run. A title built at run time (a template with a variable) has no line.
- The code shown with an error is the first line of the stack inside your project, so a failure in a page object
  shows the page object. Code in `node_modules` is skipped.
- A step still running when its test ends (a command cut by the timeout of the test) is shown as failed or passed
  like the attempt.
- A spec file whose worker crashed before it reported anything is listed with a note, so it is never just missing.
- There is no trace: that is a file of Playwright, which WebdriverIO has no equal of. The replay and the timeline
  show what a trace is opened for. A video is recorded where the browser can (see [Video](#video)).
- With several tabs open, each step shows the URL of the tab its command was called on, and a step inside an
  iframe shows the URL of its page. In a WebDriver BiDi session WebdriverIO 10 has no `switchWindow` or
  `switchFrame`: a tab or a frame is an object with commands of its own (`browser.browsingContexts()`,
  `page.frame('#newsletter')`), and the commands run on it are steps like any other.
- The status of a request is kept even when the page leaves before the answer ends, and a request answered by a
  mock stays marked after the test calls `restore()` on it.
- A spec file that cannot be loaded (a failing import, a syntax error) is listed with a note. WebdriverIO prints the
  cause in its own output.
- A multiremote session is reported without a browser name.
- Commands that run at the same time (`Promise.all`) may show up as one step: the adapter follows one command at a
  time.
- Text passed to `browser.keys()` is shown as typed, whatever field has the focus.
- The CLI (`npx lumyn generate`, `npx lumyn open`) is part of the core package, [`@lumyn/core`](../lumyn/README.md),
  installed with this adapter. With pnpm or Yarn 2 and later, also add `@lumyn/core` to your `devDependencies`: they
  only expose the commands of direct dependencies. To merge the results of several machines or of other
  frameworks into one report, see [Merging results](../lumyn/README.md#cli).
- The package is ESM only, like WebdriverIO 10.
