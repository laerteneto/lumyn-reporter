# @lumyn/cypress

Cypress adapter for [Lumyn](../lumyn/README.md), a test report that tells you **why** a test failed. It is written for
developers and QA, and also for teammates who don't write tests. The report is a single HTML file you open with a
double click, no server needed. If you also use Playwright, [`@lumyn/playwright`](../playwright/README.md)
produces the same report.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/overview.png)

What you get:

- the release verdict first (a traffic light and a health score), then the run in numbers: passed, flaky, failed and skipped
  tests, each counted once, the pass rate and the duration;
- every Cypress command as a step, grouped by hook (`before each`, test body and so on);
- errors with the code around the failing line, the stack trace and a copy button;
- screenshots of every attempt, the video of each spec, the app's `console.error` and `console.warn`, uncaught
  exceptions and the requests the app made (`fetch` and XHR), all in one timeline with the steps;
- a replay of each failed attempt: the page as it was, played back inside the report, step by step;
- retries shown as attempts, with flaky tests detected automatically;
- the reason behind each failure in plain words (assertion, element not found, application error…);
- severity, owner, description, links to issues and test cases, and your own attachments for each test;
- history between runs, a likely cause for each failure, a "Copy for AI" button and a summary of the run to export
  as PDF or CSV, all described in the [`@lumyn/core` README](../lumyn/README.md);
- search, filters, links to any test and keyboard shortcuts (`/`, `j`/`k`, `f`, `Esc`);
- English and Portuguese, light and dark theme, WCAG 2.2 AA contrast and full keyboard use (see
  [Accessibility](../lumyn/README.md#accessibility)).

## Install

```bash
npm i -D @lumyn/cypress
```

Register the plugin in `cypress.config.js` (or `.ts`):

```js
import { defineConfig } from 'cypress';
import lumyn from '@lumyn/cypress';

export default defineConfig({
  e2e: {
    setupNodeEvents(on, config) {
      return lumyn(on, config, { reportTitle: 'My App E2E' });
    },
  },
});
```

With CommonJS, use `const { lumyn } = require('@lumyn/cypress')`.

Then import the support file in `cypress/support/e2e.js`:

```js
import '@lumyn/cypress/support';
```

Run `npx cypress run --browser chrome` and the report is written to `lumyn-report/index.html`. Screenshots, videos
and replays are saved in the same folder, so share the whole `lumyn-report` folder, not only the HTML file.

## Metadata and attachments

```js
it('calculates the cart total', () => {
  cy.lumyn({
    severity: 'critical', // blocker | critical | normal | minor | trivial
    owner: 'Ana Souza',
    description: 'The total must be the sum of every item.',
    issue: 'https://jira.example.com/browse/SHOP-12', // or a list
    tms: 'https://tms.example.com/cases/77',
    epic: 'Shop', // epic › feature › story, to group results by product area
    feature: 'Cart',
    story: 'Totals',
    parameters: { user: 'admin', products: ['Notebook', 'Pen'] }, // values of a data-driven test
  });
  cy.request('/api/cart').then(({ body }) => cy.lumynAttach('cart response', body)); // objects are saved as JSON
});
```

`issue`, `tms` and `links` take full addresses (`https://…`). Anything else, such as an issue key alone, is shown as
text and not as a link.

## Custom steps

You can group commands under a step with a name. The group shows up in the report and in the Cypress Command Log:

```js
cy.lumynStep('Add every product', () => {
  cy.get('.add').each(($button) => cy.wrap($button).click());
});
```

Commands that Cypress already groups (`cy.within`, `cy.session`…) are nested in the report as well.

In TypeScript projects, the support import also brings the types for `cy.lumyn`, `cy.lumynAttach` and `cy.lumynStep`.

## Your own `setupNodeEvents` listeners

Cypress keeps only one listener per event, so a second `on('after:spec', …)` quietly replaces the first one. Wrap
`on` with `composeOn` and both your listeners and Lumyn's will run:

```js
import lumyn, { composeOn } from '@lumyn/cypress';

setupNodeEvents(on, config) {
  on = composeOn(on);
  on('after:spec', (spec, results) => { /* yours */ });
  return lumyn(on, config);
}
```

## Browsers

Chrome, Edge and Firefox work with no extra setup. For WebKit (Safari's engine):

```bash
npm i -D playwright-webkit
npx playwright install webkit
```

```js
export default defineConfig({ experimentalWebKitSupport: true /* … */ });
```

Then run `npx cypress run --browser webkit`. On Linux, WebKit also needs system libraries:
`npx playwright install --with-deps webkit` installs them.

## Options

| Option           | Default                               | What it does                                                                                                                                                                              |
| ---------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resultsDir`     | `lumyn-results`                       | Where raw results go (one JSON per spec, plus attachments)                                                                                                                                |
| `reportDir`      | `lumyn-report`                        | Where the HTML report is written                                                                                                                                                          |
| `reportTitle`    | `Lumyn Test Report`                   | Title shown in the report                                                                                                                                                                 |
| `cleanResults`   | `true`                                | Deletes previous results when the run starts                                                                                                                                              |
| `generateReport` | `true`                                | Builds the HTML report at the end of `cypress run`                                                                                                                                        |
| `includeVideo`   | `true`                                | Copies spec videos into the report (needs `video: true`)                                                                                                                                  |
| `environment`    |                                       | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                                                                                                       |
| `history`        | `{ path: '.lumyn/history.json' }`     | History between runs (trends, flaky score). `{ storage: 'git' }` keeps it in your repository, `false` turns it off. See [History](../lumyn/README.md#history)                             |
| `gates`          | `{ greenScore: 95, yellowScore: 80 }` | Rules of the traffic light at the top of the report. `false` hides it. See [Health score and quality gates](../lumyn/README.md#health-score-and-quality-gates)                            |
| `quarantine`     | `lumyn.quarantine.json`               | File that lists the tests in quarantine: they run, but don't count in the health score or the traffic light. `false` ignores it. See [Quarantine](../lumyn/README.md#quarantine)          |
| `replay`         | `'on-failure'`                        | Records the page and keeps the recording of failed attempts, to play back in the report. `'always'` keeps every attempt, `false` records nothing. See [Replay](../lumyn/README.md#replay) |

## CLI

The CLI is part of the core package, [`@lumyn/core`](../lumyn/README.md), which is installed with this adapter.
With pnpm or Yarn 2 and later, also add `@lumyn/core` to your `devDependencies`: they only expose the commands of
direct dependencies.

```bash
npx lumyn generate --results lumyn-results --output lumyn-report --title "Nightly" --open
npx lumyn open lumyn-report
```

If your specs run in parallel on several CI machines, pass the `lumyn-results` folder of each machine to
`lumyn generate` (`-r machine-1/lumyn-results -r machine-2/lumyn-results`) and you get one report. The same works for
runs in different browsers: each browser keeps its own results in the merged report, with a filter by browser.

## Notes

- Lumyn listens to `before:run`, `before:spec`, `after:spec`, `after:run` and `after:screenshot`. If you listen to
  any of them too, use `composeOn` (see above).
- On WebKit, Cypress' support is still experimental and doesn't give code snippets or source-mapped stack traces, so
  errors show only the message and the stack.
- Requires Cypress 16 or later.
