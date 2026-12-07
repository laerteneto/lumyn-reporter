# lumyn

**Lumyn** is the test report that explains _why_ a test failed — for developers, QA and
non-technical teammates alike. One self-contained HTML file: open it with a double click, no server.

This is the **core** package. It contains the results format, the report generator, the report UI and
the `lumyn` CLI. To collect results, add the adapter for your framework:

| Framework   | Adapter                                                |
| ----------- | ------------------------------------------------------ |
| Cypress 16+ | [`cypress-lumyn-reporter`](../cypress/README.md)       |
| Playwright  | [`playwright-lumyn-reporter`](../playwright/README.md) |

Adapters depend on `lumyn` and generate the report automatically at the end of the run.

## CLI

```bash
npx lumyn generate --results lumyn-results --output lumyn-report --title "Nightly" --open
npx lumyn open lumyn-report
```

Running tests on several CI machines, or with several frameworks? Pass every results folder — they are
merged into one report (specs split across shards are combined, attachment names never collide):

```bash
npx lumyn generate -r machine-1/lumyn-results -r machine-2/lumyn-results -r playwright/lumyn-results
```

## Why it failed

Every failed attempt gets a category, detected from the error, explained in plain language in the report:
`assertion`, `element` (not found / not visible / not clickable), `timeout`, `app-error` (uncaught exception
in the application), `network` and `other`. Use `categorizeFailure(error)` in your own tooling.

## Writing an adapter

Any test framework can produce a Lumyn report. Collect the results, then use the core API:

```ts
import { ResultsWriter, SCHEMA_VERSION, writeReport } from 'lumyn';

const writer = new ResultsWriter('lumyn-results');
writer.prepare(); // clean previous results
writer.writeSpec({ schemaVersion: SCHEMA_VERSION /* … LumynSpecResult */ });
writer.writeRun({ schemaVersion: SCHEMA_VERSION /* … LumynRunInfo */ });
writeReport({ resultsDir: 'lumyn-results', outDir: 'lumyn-report' });
```

All types (`LumynSpecResult`, `LumynTest`, `LumynAttempt`, `LumynStep`…) are exported from `lumyn`.
