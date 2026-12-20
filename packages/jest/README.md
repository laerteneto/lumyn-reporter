# @lumyn/jest

Jest adapter for [Lumyn](../lumyn/README.md), a test report that tells you **why** a test failed. The report is a
single HTML file you open with a double click, no server needed. The Cypress, Playwright, WebdriverIO and Vitest
adapters produce the same report, and reports from different frameworks can be merged into one.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/overview-jest.png)

What you get:

- the release verdict first (a traffic light and a health score), then the run in numbers: passed, flaky, failed, skipped and todo
  tests, each counted once, the pass rate and the duration;
- errors with the code around the failing line and colored `- Expected / + Received` diffs;
- the reason behind each failure in plain words (assertion, application error, timeout…);
- history between runs, a likely cause for each failure, a "Copy for AI" button and a summary of the run to export
  as PDF or CSV, all described in the [`@lumyn/core` README](../lumyn/README.md);
- retries (`jest.retryTimes`) shown as attempts, with flaky tests detected automatically;
- severity, owner, description, links to issues, the parameters of `test.each`, epic, feature and story, custom steps
  and attachments, through an optional API;
- support for JavaScript and TypeScript tests (ts-jest, Babel or SWC);
- WCAG 2.2 AA contrast and full keyboard use (see [Accessibility](../lumyn/README.md#accessibility)).

## Install

```bash
npm i -D @lumyn/jest
```

```js
// jest.config.js
module.exports = {
  reporters: ['default', ['@lumyn/jest', { reportTitle: 'My App Unit Tests' }]],
  testLocationInResults: true, // recommended, so the report shows the line of each test
};
```

Run `npx jest` and the report is written to `lumyn-report/index.html` in Jest's `rootDir`. Attachments are saved in
the same folder, so share the whole `lumyn-report` folder, not only the HTML file.

### Retries and flaky tests

```js
// jest.setup.js (listed in setupFilesAfterEnv), or at the top of a test file
jest.retryTimes(2, { logErrorsBeforeRetry: true }); // logErrorsBeforeRetry keeps the error of each failed attempt
```

## Steps, metadata and attachments (optional)

```ts
import { lumyn } from '@lumyn/jest/api';

test('calculates the cart total', async () => {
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
  const cart = await lumyn.step('build the cart', () => buildCart());
  lumyn.attach('cart', cart); // objects are saved as JSON
  lumyn.step('check the total', () => expect(total(cart)).toBe(25.4));
});
```

`issue`, `tms` and `links` take full addresses (`https://…`). Anything else, such as an issue key alone, is shown as
text and not as a link.

Jest runs tests in separate worker processes, so the API passes its data to the reporter through temporary files. That
means it only works when `@lumyn/jest` is listed in `reporters`. Importing the API in a test file also marks
the start of every attempt, which is how steps get split per retry.

## Options

| Option           | Default                               | What it does                                                                                                                                                                     |
| ---------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resultsDir`     | `lumyn-results`                       | Where raw results go (one JSON per test file, plus attachments)                                                                                                                  |
| `reportDir`      | `lumyn-report`                        | Where the HTML report is written                                                                                                                                                 |
| `reportTitle`    | `Lumyn Test Report`                   | Title shown in the report                                                                                                                                                        |
| `cleanResults`   | `true`                                | Deletes previous results when the run starts                                                                                                                                     |
| `generateReport` | `true`                                | Builds the HTML report when the run ends                                                                                                                                         |
| `environment`    |                                       | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                                                                                              |
| `history`        | `{ path: '.lumyn/history.json' }`     | History between runs (trends, flaky score). `{ storage: 'git' }` keeps it in your repository, `false` turns it off. See [History](../lumyn/README.md#history)                    |
| `gates`          | `{ greenScore: 95, yellowScore: 80 }` | Rules of the traffic light at the top of the report. `false` hides it. See [Health score and quality gates](../lumyn/README.md#health-score-and-quality-gates)                   |
| `quarantine`     | `lumyn.quarantine.json`               | File that lists the tests in quarantine: they run, but don't count in the health score or the traffic light. `false` ignores it. See [Quarantine](../lumyn/README.md#quarantine) |

## Notes

- Requires Jest 29 or later (CI runs the demo on Jest 29 and on Jest 30). Console output is not captured yet,
  because Jest only reports it per file.
- The CLI (`npx lumyn generate`, `npx lumyn open`) is part of the core package, [`@lumyn/core`](../lumyn/README.md), installed with this adapter.
  With pnpm or Yarn 2 and later, also add `@lumyn/core` to your `devDependencies`: they only expose the commands of
  direct dependencies.
