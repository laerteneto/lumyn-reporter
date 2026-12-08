# cypress-lumyn-reporter

Cypress adapter for **[Lumyn](../lumyn/README.md)** — the test report that shows _why_ a test failed, for
developers, QA and non-technical teammates alike. One self-contained HTML file: open it with a double click,
no server. (Using Playwright too? [`playwright-lumyn-reporter`](../playwright/README.md) produces the same report.)

- Clear summary: pass rate, failed / flaky / skipped, duration
- Every Cypress command as a step, grouped by hook (`before each`, test body…)
- Errors with the **code frame** of the failing line, stack trace and copy button
- Screenshots per attempt, video per spec, app `console.error`/`warn` and uncaught exceptions
- Retries shown as attempts, **flaky tests** detected automatically
- **Why it failed**: every failure classified in plain language (assertion, element not found, app error…)
- Severity, owner, description, issue / test-case links and custom attachments per test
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

## Metadata and attachments

```js
it('calculates the cart total', () => {
  cy.lumyn({
    severity: 'critical', // blocker | critical | normal | minor | trivial
    owner: 'Ana Souza',
    description: 'The total must be the sum of every item.',
    issue: 'https://jira.example.com/browse/SHOP-12', // or a list
    tms: 'https://tms.example.com/cases/77',
    epic: 'Shop', // behavior hierarchy: epic › feature › story
    feature: 'Cart',
    story: 'Totals',
    parameters: { user: 'admin', products: ['Notebook', 'Pen'] }, // data-driven values
  });
  cy.request('/api/cart').then(({ body }) => cy.lumynAttach('cart response', body)); // objects → JSON
});
```

## Custom steps

Group commands under a named step — in the report and in the Cypress Command Log:

```js
cy.lumynStep('Add every product', () => {
  cy.get('.add').each(($button) => cy.wrap($button).click());
});
```

Commands that Cypress already groups (`cy.within`, `cy.session`…) are nested in the report too.

TypeScript projects get types for `cy.lumyn`, `cy.lumynAttach` and `cy.lumynStep` from the support import.

## Your own `setupNodeEvents` listeners

Cypress keeps **one listener per event**, so a second `on('after:spec', …)` silently replaces the first.
Wrap `on` with `composeOn` and every listener — yours and Lumyn's — runs:

```js
import lumyn, { composeOn } from 'cypress-lumyn-reporter';

setupNodeEvents(on, config) {
  on = composeOn(on);
  on('after:spec', (spec, results) => { /* yours */ });
  return lumyn(on, config);
}
```

## Browsers

Electron, Chrome, Edge and Firefox work out of the box. For **WebKit** (Safari's engine):

```bash
npm i -D playwright-webkit
npx playwright install webkit
```

```js
export default defineConfig({ experimentalWebKitSupport: true /* … */ });
```

Then `npx cypress run --browser webkit`.

## Options

| Option           | Default                           | Description                                                                                                  |
| ---------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `resultsDir`     | `lumyn-results`                   | Raw results (one JSON per spec + attachments)                                                                |
| `reportDir`      | `lumyn-report`                    | Generated HTML report                                                                                        |
| `reportTitle`    | `Lumyn Test Report`               | Title shown in the report                                                                                    |
| `cleanResults`   | `true`                            | Delete previous results when the run starts                                                                  |
| `generateReport` | `true`                            | Build the HTML report at the end of `cypress run`                                                            |
| `includeVideo`   | `true`                            | Copy spec videos into the report (needs `video: true`)                                                       |
| `environment`    | —                                 | Extra values shown in the report, e.g. `{ 'App version': '2.4.1' }`                                          |
| `history`        | `{ path: '.lumyn/history.json' }` | History between runs (trends, flaky score); `false` turns it off — see [History](../lumyn/README.md#history) |

## CLI

The CLI comes from the [`lumyn`](../lumyn/README.md) core package (installed with this adapter):

```bash
npx lumyn generate --results lumyn-results --output lumyn-report --title "Nightly" --open
npx lumyn open lumyn-report
```

Running specs in parallel on several CI machines? Copy every machine's `lumyn-results` folder into one
directory and run `lumyn generate` once — results are merged automatically.

## Notes

- Lumyn listens to `before:run`, `before:spec`, `after:spec`, `after:run` and `after:screenshot` — use
  `composeOn` (above) if you listen to them too.
- On **WebKit** (Cypress' experimental Safari engine support), Cypress does not provide code frames or
  source-mapped stack traces, so errors show the message and stack only.
- Requires **Cypress 16+**. Target browsers: Chrome, Edge, Firefox and WebKit (Safari engine, via Cypress' experimental WebKit support).
