# cypress-lumyn-reporter

Cypress adapter for **[Lumyn](../lumyn/README.md)** — the test report that shows *why* a test failed, for
developers, QA and non-technical teammates alike. One self-contained HTML file: open it with a double click,
no server. (Using Playwright too? [`playwright-lumyn-reporter`](../playwright/README.md) produces the same report.)

- Clear summary: pass rate, failed / flaky / skipped, duration
- Every Cypress command as a step, grouped by hook (`before each`, test body…)
- Errors with the **code frame** of the failing line, stack trace and copy button
- Screenshots per attempt, video per spec, app `console.error`/`warn` and uncaught exceptions
- Retries shown as attempts, **flaky tests** detected automatically
- Search, filters, deep links, keyboard shortcuts (`/`, `j`/`k`, `f`, `Esc`)
- English and Portuguese, light and dark theme

## Install

```bash
npm i -D cypress-lumyn-reporter
```

**1. Register the plugin** in `cypress.config.js` / `.ts`:

```js
import { defineConfig } from 'cypress';
import lumyn from 'cypress-lumyn-reporter';

export default defineConfig({
  e2e: {
    setupNodeEvents(on, config) {
      return lumyn(on, config, { reportTitle: 'My App — E2E' });
    },
  },
});
```

CommonJS: `const { lumyn } = require('cypress-lumyn-reporter')`.

**2. Import the support file** in `cypress/support/e2e.js`:

```js
import 'cypress-lumyn-reporter/support';
```

**3. Run** `npx cypress run`. The report is written to `lumyn-report/index.html`.

## Options

| Option | Default | Description |
|---|---|---|
| `resultsDir` | `lumyn-results` | Raw results (one JSON per spec + attachments) |
| `reportDir` | `lumyn-report` | Generated HTML report |
| `reportTitle` | `Lumyn Test Report` | Title shown in the report |
| `cleanResults` | `true` | Delete previous results when the run starts |
| `generateReport` | `true` | Build the HTML report at the end of `cypress run` |
| `includeVideo` | `true` | Copy spec videos into the report (needs `video: true`) |

## CLI

The CLI comes from the [`lumyn`](../lumyn/README.md) core package (installed with this adapter):

```bash
npx lumyn generate --results lumyn-results --output lumyn-report --title "Nightly" --open
npx lumyn open lumyn-report
```

Running specs in parallel on several CI machines? Copy every machine's `lumyn-results` folder into one
directory and run `lumyn generate` once — results are merged automatically.

## Notes

- Cypress keeps **one listener per event** in `setupNodeEvents`. Lumyn uses `before:run`, `before:spec`,
  `after:spec`, `after:run` and `after:screenshot`. If you also listen to these, compose the handlers
  (for example with `cypress-on-fix`).
- Requires **Cypress 16+**. Target browsers: Chrome, Edge, Firefox and WebKit (Safari engine, via Cypress' experimental WebKit support).
