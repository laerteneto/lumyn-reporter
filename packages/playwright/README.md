# playwright-lumyn-reporter

Playwright adapter for **[Lumyn](../lumyn/README.md)** — the test report that explains _why_ a test
failed. One self-contained HTML file: open it with a double click, no server.

- Clear summary: pass rate, failed / flaky / skipped, duration
- Every action and assertion as a step (`click locator('#checkout')`, `expect toHaveText`…), grouped by hook,
  with `test.step` nesting
- Errors with the **code frame** of the failing line
- Screenshots, videos and traces per attempt (download the trace or open it with `npx playwright show-trace`)
- Retries shown as attempts, **flaky tests** detected automatically
- One section per project/browser (`chromium`, `firefox`, `webkit`…)
- **Why it failed**: every failure classified in plain language (assertion, element not found, timeout…)
- Severity, owner, description and issue / test-case links from annotations; any `testInfo.attach()` file
- Optional fixture that records the **browser console** and page errors

## Install

```bash
npm i -D playwright-lumyn-reporter
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [['list'], ['playwright-lumyn-reporter', { reportTitle: 'My App — E2E' }]],
  use: {
    // Recommended: richer reports
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
});
```

Run `npx playwright test`. The report is written to `lumyn-report/index.html` (next to the config file).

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
      { type: 'epic', description: 'Shop' }, // behavior hierarchy: epic › feature › story
      { type: 'feature', description: 'Cart' },
      { type: 'story', description: 'Totals' },
      { type: 'parameter', description: 'user=admin' }, // data-driven values, one per annotation
    ],
  },
  async ({ page }, testInfo) => {
    await testInfo.attach('cart', { body: JSON.stringify(cart), contentType: 'application/json' });
  },
);
```

## Browser console (optional)

A Playwright reporter cannot see the browser console. Import `test` from the Lumyn fixture instead of
`@playwright/test` and errors, warnings and uncaught page errors appear in the report:

```ts
import { test, expect } from 'playwright-lumyn-reporter/fixture';
```

Already have your own fixtures? Merge them: `base.extend(lumynFixtures)` (`lumynFixtures` is exported too).

## Options

| Option           | Default                           | Description                                                                                                  |
| ---------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `resultsDir`     | `lumyn-results`                   | Raw results (one JSON per spec file and project + attachments)                                               |
| `reportDir`      | `lumyn-report`                    | Generated HTML report                                                                                        |
| `reportTitle`    | `Lumyn Test Report`               | Title shown in the report                                                                                    |
| `cleanResults`   | `true`                            | Delete previous results when the run starts                                                                  |
| `generateReport` | `true`                            | Build the HTML report when the run ends                                                                      |
| `environment`    | —                                 | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                          |
| `history`        | `{ path: '.lumyn/history.json' }` | History between runs (trends, flaky score); `false` turns it off — see [History](../lumyn/README.md#history) |

## Notes

- The CLI (`npx lumyn generate`, `npx lumyn open`) comes from the [`lumyn`](../lumyn/README.md) core package.
