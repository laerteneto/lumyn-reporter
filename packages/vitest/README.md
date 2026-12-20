# @lumyn/vitest

Vitest adapter for [Lumyn](../lumyn/README.md), a test report that tells you **why** a test failed. The report is a
single HTML file you open with a double click, no server needed. The Cypress, Playwright, WebdriverIO and Jest
adapters produce the same report, and reports from different frameworks can be merged into one.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/overview-vitest.png)

What you get:

- the release verdict first (a traffic light and a health score), then the run in numbers: passed, flaky, failed, skipped and todo
  tests, each counted once, the pass rate and the duration;
- errors with the code around the failing line and colored `- Expected / + Received` diffs;
- the reason behind each failure in plain words (assertion, application error, timeout…);
- history between runs, a likely cause for each failure, a "Copy for AI" button and a summary of the run to export
  as PDF or CSV, all described in the [`@lumyn/core` README](../lumyn/README.md);
- every retry as an attempt, with its own error, steps and console output, and flaky tests detected automatically;
- the `console.log` and `console.error` output of each test;
- severity, owner, description, links to issues, the parameters of `test.each`, epic, feature and story, custom steps
  and attachments, through an optional API or Vitest's own annotations;
- support for JavaScript and TypeScript tests;
- WCAG 2.2 AA contrast and full keyboard use (see [Accessibility](../lumyn/README.md#accessibility)).

## Install

```bash
npm i -D @lumyn/vitest
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    retry: 2, // optional, lets the report spot flaky tests
    reporters: ['default', ['@lumyn/vitest', { reportTitle: 'My App Unit Tests' }]],
  },
});
```

Run `npx vitest run` and the report is written to `lumyn-report/index.html`, in the Vitest root folder. Attachments
are saved in the same folder, so share the whole `lumyn-report` folder, not only the HTML file.

## Steps, metadata and attachments (optional)

```ts
import { lumyn } from '@lumyn/vitest/api';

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

Vitest's own annotations work too: the value comes first, then the kind. Annotations that carry an attachment show up
in the report as well.

```ts
test('adds the prices', async ({ annotate }) => {
  await annotate('critical', 'severity');
});
```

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

- Requires Vitest 5 or later. The reporter turns on Vitest's `includeTaskLocation`, so the report can show the line of
  each test.
- Console output goes to the attempt that printed it when the timestamps make that clear. When retries ran within the
  same millisecond, their output stays with the last attempt.
- The CLI (`npx lumyn generate`, `npx lumyn open`) is part of the core package, [`@lumyn/core`](../lumyn/README.md), installed with this adapter.
  With pnpm or Yarn 2 and later, also add `@lumyn/core` to your `devDependencies`: they only expose the commands of
  direct dependencies.
