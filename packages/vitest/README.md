# vitest-lumyn-reporter

Vitest adapter for **[Lumyn](../lumyn/README.md)** — the test report that explains _why_ a test failed. One
self-contained HTML file: open it with a double click, no server. Using other frameworks too? The Cypress,
Playwright and Jest adapters produce the same report, and the reports can be merged.

- Clear summary: pass rate, failed / flaky / skipped / todo, duration
- Errors with the **code frame** of the failing line and colored `- Expected / + Received` diffs
- **Why it failed** in plain language (assertion, application error, timeout…)
- Every retry as an attempt, with its own error, steps and console output; **flaky tests** detected automatically
- `console.log` / `console.error` output per test
- Severity, owner, description, issue links, parameters of `test.each`, epic › feature › story, custom steps and
  attachments through an optional API or Vitest annotations
- Works with JavaScript and TypeScript tests

## Install

```bash
npm i -D vitest-lumyn-reporter
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    retry: 2, // optional: lets the report detect flaky tests
    reporters: ['default', ['vitest-lumyn-reporter', { reportTitle: 'My App — Unit' }]],
  },
});
```

Run `npx vitest run`. The report is written to `lumyn-report/index.html` (next to the Vitest root).

## Steps, metadata and attachments (optional)

```ts
import { lumyn } from 'vitest-lumyn-reporter/api';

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

Vitest's own annotations work too: `context.annotate('critical', 'severity')`, and annotations with attachments
appear in the report.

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

- Requires Vitest 5+. The reporter turns on `includeTaskLocation` so the report shows the line of each test.
- Console output is assigned to the attempt that printed it when timestamps allow; lines printed by retries that
  ran within the same millisecond stay on the final attempt.
- The CLI (`npx lumyn generate`, `npx lumyn open`) comes from the [`lumyn`](../lumyn/README.md) core package.
