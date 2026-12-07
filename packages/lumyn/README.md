# lumyn

**Lumyn** is the test report that explains _why_ a test failed — for developers, QA and
non-technical teammates alike. One self-contained HTML file: open it with a double click, no server.

This is the **core** package. It contains the results format, the report generator, the report UI and
the `lumyn` CLI. To collect results, add the adapter for your framework:

| Framework   | Adapter                                                |
| ----------- | ------------------------------------------------------ |
| Cypress 16+ | [`cypress-lumyn-reporter`](../cypress/README.md)       |
| Playwright  | [`playwright-lumyn-reporter`](../playwright/README.md) |
| Jest 29+    | [`jest-lumyn-reporter`](../jest/README.md)             |
| Vitest 5+   | [`vitest-lumyn-reporter`](../vitest/README.md)         |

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

## Using it in CI

Lumyn runs inside your test framework and only writes files (`lumyn-results/`, `lumyn-report/`), so it works
the same locally and on any CI provider. Keep `lumyn-report/` as a build artifact: anyone can download it and
open `index.html` with a double click.

Branch, commit and a link to the build appear in the report header automatically on GitHub Actions, GitLab CI,
Jenkins, CircleCI, Azure DevOps, Bitbucket Pipelines, Buildkite and TeamCity.

```yaml
# GitHub Actions
- run: npx cypress run # or: npx playwright test
- uses: actions/upload-artifact@v7
  if: always() # keep the report when tests fail
  with:
    name: lumyn-report
    path: lumyn-report
```

```yaml
# GitLab CI
e2e:
  script: npx playwright test
  artifacts:
    when: always
    expose_as: Lumyn report
    paths: [lumyn-report/]
```

**Jenkins**: archive the folder with `archiveArtifacts artifacts: 'lumyn-report/**', allowEmptyArchive: true`.
If you view it through the _HTML Publisher_ plugin, Jenkins' default Content Security Policy blocks JavaScript
and the report renders blank (the same happens with other single-page reports). Prefer configuring a
[Resource Root URL](https://www.jenkins.io/doc/book/security/user-content/#resource-root-url) — files are then
served from a separate domain without that restriction — or download the artifact and open it locally. Relaxing
`hudson.model.DirectoryBrowserSupport.CSP` also works but weakens Jenkins' protection for every archived file.

**Parallel machines / shards**: upload each machine's `lumyn-results/` and merge them in a final job with
`npx lumyn generate -r results-1 -r results-2 …` (see the CLI section).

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

Helpers for adapters: `codeFrameFromSource(file, line, column)` builds a code frame from the source file,
`locationInStack(stack, file)` finds the failing line of a test file, `categorizeFailure(error)` explains a failure,
`metaFromAnnotations(...)` maps annotations to metadata, and `createRuntimeApi(emit)` gives tests the
`meta / step / attach` API (used by the Jest and Vitest adapters).
