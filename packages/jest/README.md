# jest-lumyn-reporter

Jest adapter for **[Lumyn](../lumyn/README.md)** — the test report that explains _why_ a test failed. One
self-contained HTML file: open it with a double click, no server. Using other frameworks too? The Cypress,
Playwright and Vitest adapters produce the same report, and the reports can be merged.

- Clear summary: pass rate, failed / flaky / skipped / todo, duration
- Errors with the **code frame** of the failing line and colored `- Expected / + Received` diffs
- **Why it failed** in plain language (assertion, application error, timeout…)
- Retries (`jest.retryTimes`) shown as attempts, **flaky tests** detected automatically
- Severity, owner, description, issue links, parameters of `test.each`, epic › feature › story, custom steps and
  attachments through an optional API
- Works with JavaScript and TypeScript tests (ts-jest, Babel or SWC)

## Install

```bash
npm i -D jest-lumyn-reporter
```

```js
// jest.config.js
module.exports = {
  reporters: ['default', ['jest-lumyn-reporter', { reportTitle: 'My App — Unit' }]],
  testLocationInResults: true, // recommended: shows the line of each test
};
```

Run `npx jest`. The report is written to `lumyn-report/index.html` (in Jest's `rootDir`).

### Retries and flaky tests

```js
// jest.setup.js (in setupFilesAfterEnv) or at the top of a test file
jest.retryTimes(2, { logErrorsBeforeRetry: true }); // logErrorsBeforeRetry keeps the error of each failed attempt
```

## Steps, metadata and attachments (optional)

```ts
import { lumyn } from 'jest-lumyn-reporter/api';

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

Jest runs tests in worker processes; the API sends its data to the reporter through temporary files, so it only
works when `jest-lumyn-reporter` is in `reporters`. Importing the API in a test file also marks the start of every
attempt, so steps are split per retry.

## Options

| Option           | Default                           | Description                                                                                                  |
| ---------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `resultsDir`     | `lumyn-results`                   | Raw results (one JSON per test file + attachments)                                                           |
| `reportDir`      | `lumyn-report`                    | Generated HTML report                                                                                        |
| `reportTitle`    | `Lumyn Test Report`               | Title shown in the report                                                                                    |
| `cleanResults`   | `true`                            | Delete previous results when the run starts                                                                  |
| `generateReport` | `true`                            | Build the HTML report when the run ends                                                                      |
| `environment`    | —                                 | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                          |
| `history`        | `{ path: '.lumyn/history.json' }` | History between runs (trends, flaky score); `false` turns it off — see [History](../lumyn/README.md#history) |

## Notes

- Requires Jest 29+ (tested with Jest 30). Console output is not captured yet (Jest only reports it per file).
- The CLI (`npx lumyn generate`, `npx lumyn open`) comes from the [`lumyn`](../lumyn/README.md) core package.
