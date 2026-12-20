# @lumyn/playwright

Playwright adapter for [Lumyn](../lumyn/README.md), a test report that tells you **why** a test failed. The report is
a single HTML file you open with a double click, no server needed.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/overview-playwright.png)

What you get:

- the release verdict first (a traffic light and a health score), then the run in numbers: passed, flaky, failed and skipped
  tests, each counted once, the pass rate and the duration;
- every action and assertion as a step (`click locator('#checkout')`, `expect toHaveText`…), grouped by hook and
  nested by `test.step`;
- errors with the code around the failing line;
- screenshots, videos and traces of every attempt (download the trace or open it with `npx playwright show-trace`);
- retries shown as attempts, with flaky tests detected automatically;
- one section per project or browser (`chromium`, `firefox`, `webkit`…);
- the reason behind each failure in plain words (assertion, element not found, timeout…);
- severity, owner, description and links to issues and test cases taken from annotations, plus any file you add
  with `testInfo.attach()`;
- history between runs, a likely cause for each failure, a "Copy for AI" button and a summary of the run to export
  as PDF or CSV, all described in the [`@lumyn/core` README](../lumyn/README.md);
- an optional fixture that records the browser console, page errors, the requests of the application and a replay
  of each failed test, played back inside the report;
- WCAG 2.2 AA contrast and full keyboard use (see [Accessibility](../lumyn/README.md#accessibility)).

## Install

```bash
npm i -D @lumyn/playwright
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [['list'], ['@lumyn/playwright', { reportTitle: 'My App E2E' }]],
  use: {
    // recommended, so the report has more to show
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
});
```

Run `npx playwright test` and the report is written to `lumyn-report/index.html`, next to the config file.
Screenshots, videos and replays are saved in the same folder, so share the whole `lumyn-report` folder, not only the
HTML file.

The reporter alone has no access to the browser. For the console, the requests and the replay of failed tests, also
import `test` from the Lumyn fixture in your tests, as shown in
[Browser console, requests and replay](#browser-console-requests-and-replay-optional).

## Metadata (annotations)

```ts
test(
  'calculates the cart total',
  {
    annotation: [
      { type: 'severity', description: 'critical' }, // blocker | critical | normal | minor | trivial
      { type: 'owner', description: 'Ana Souza' },
      { type: 'description', description: 'The total must be the sum of every item.' },
      { type: 'issue', description: 'https://jira.example.com/browse/SHOP-12' },
      { type: 'tms', description: 'https://tms.example.com/cases/77' },
      { type: 'epic', description: 'Shop' }, // epic › feature › story, to group results by product area
      { type: 'feature', description: 'Cart' },
      { type: 'story', description: 'Totals' },
      { type: 'parameter', description: 'user=admin' }, // one annotation per value of a data-driven test
    ],
  },
  async ({ page }, testInfo) => {
    await testInfo.attach('cart', { body: JSON.stringify(cart), contentType: 'application/json' });
  },
);
```

The `issue`, `tms` and `link` annotations take full addresses (`https://…`). Anything else, such as an issue key
alone, is shown as text and not as a link.

## Browser console, requests and replay (optional)

A Playwright reporter has no access to the browser. If you import `test` from the Lumyn fixture instead of
`@playwright/test`, the console errors and warnings, the uncaught page errors and the requests of the application
show up in the timeline of each test, and a failed test gets a replay of its page:

```ts
import { test, expect } from '@lumyn/playwright/fixture';
```

If you already have your own fixtures, merge them with `base.extend(lumynFixtures)` (`lumynFixtures` is exported
too).

For requests, the fixture keeps the method, the URL, the status and the time of every `fetch` and XHR call, and of
any other request (a page, a script, an image) that failed. It never stores headers or bodies. See
[the timeline of a test](../lumyn/README.md#the-timeline-of-a-test) for how they are shown.

For the replay, the fixture records the page of the test (its HTML and every change to it) and the report plays it
back step by step, in sync with the timeline. Every test is recorded, and only the attempts that failed keep their
recording; the `replay` option below changes that. [Replay](../lumyn/README.md#replay) explains what a recording
holds and what it leaves out. Three things are specific to Playwright:

- The replay shows the pages of the `context` fixture, the one `page` comes from. A context you create yourself
  with `browser.newContext()` is not recorded.
- A recording follows one page at a time. If the test opens a second tab or a popup, the replay stays on the first
  one, and moves to another only after the first closes.
- The trace is still there. The replay is for a quick look inside the report, without installing anything; the
  trace has more (network bodies, the console, the source) and opens with `npx playwright show-trace`.

## Options

| Option           | Default                               | What it does                                                                                                                                                                                 |
| ---------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resultsDir`     | `lumyn-results`                       | Where raw results go (one JSON per spec file and project, plus attachments)                                                                                                                  |
| `reportDir`      | `lumyn-report`                        | Where the HTML report is written                                                                                                                                                             |
| `reportTitle`    | `Lumyn Test Report`                   | Title shown in the report                                                                                                                                                                    |
| `cleanResults`   | `true`                                | Deletes previous results when the run starts                                                                                                                                                 |
| `generateReport` | `true`                                | Builds the HTML report when the run ends                                                                                                                                                     |
| `environment`    |                                       | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                                                                                                          |
| `history`        | `{ path: '.lumyn/history.json' }`     | History between runs (trends, flaky score). `{ storage: 'git' }` keeps it in your repository, `false` turns it off. See [History](../lumyn/README.md#history)                                |
| `gates`          | `{ greenScore: 95, yellowScore: 80 }` | Rules of the traffic light at the top of the report. `false` hides it. See [Health score and quality gates](../lumyn/README.md#health-score-and-quality-gates)                               |
| `quarantine`     | `lumyn.quarantine.json`               | File that lists the tests in quarantine: they run, but don't count in the health score or the traffic light. `false` ignores it. See [Quarantine](../lumyn/README.md#quarantine)             |
| `replay`         | `'on-failure'`                        | Replay of the page, recorded by the fixture: `'on-failure'` keeps the attempts that failed, `'always'` keeps every attempt, `false` records nothing. See [Replay](../lumyn/README.md#replay) |

## Notes

- Requires Playwright 1.42 or later, the first version with `tag` and `annotation` in the test details. CI runs the
  latest version; older ones use the same reporter API but are not part of the CI runs.
- The CLI (`npx lumyn generate`, `npx lumyn open`) is part of the core package, [`@lumyn/core`](../lumyn/README.md), installed with this adapter.
  With pnpm or Yarn 2 and later, also add `@lumyn/core` to your `devDependencies`: they only expose the commands of
  direct dependencies.
