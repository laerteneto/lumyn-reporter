# playwright-lumyn-reporter

Playwright adapter for **[Lumyn](../lumyn/README.md)** — the test report that explains *why* a test
failed. One self-contained HTML file: open it with a double click, no server.

- Clear summary: pass rate, failed / flaky / skipped, duration
- Every action and assertion as a step (`click locator('#checkout')`, `expect toHaveText`…), grouped by hook,
  with `test.step` nesting
- Errors with the **code frame** of the failing line
- Screenshots, videos and traces per attempt (download the trace or open it with `npx playwright show-trace`)
- Retries shown as attempts, **flaky tests** detected automatically
- One section per project/browser (`chromium`, `firefox`, `webkit`…)

## Install

```bash
npm i -D playwright-lumyn-reporter
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  reporter: [
    ['list'],
    ['playwright-lumyn-reporter', { reportTitle: 'My App — E2E' }],
  ],
  use: {
    // Recommended: richer reports
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
});
```

Run `npx playwright test`. The report is written to `lumyn-report/index.html` (next to the config file).

## Options

| Option | Default | Description |
|---|---|---|
| `resultsDir` | `lumyn-results` | Raw results (one JSON per spec file and project + attachments) |
| `reportDir` | `lumyn-report` | Generated HTML report |
| `reportTitle` | `Lumyn Test Report` | Title shown in the report |
| `cleanResults` | `true` | Delete previous results when the run starts |
| `generateReport` | `true` | Build the HTML report when the run ends |

## Notes

- The application's browser console is not captured yet (a Playwright reporter cannot see it); it is planned
  through an optional fixture.
- The CLI (`npx lumyn generate`, `npx lumyn open`) comes from the [`lumyn`](../lumyn/README.md) core package.
