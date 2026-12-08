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
npx lumyn generate -r lumyn-results --history .lumyn/history.json   # compare with previous runs
npx lumyn open lumyn-report
```

Running tests on several CI machines, or with several frameworks? Pass every results folder — they are
merged into one report (specs split across shards are combined, attachment names never collide):

```bash
npx lumyn generate -r machine-1/lumyn-results -r machine-2/lumyn-results -r playwright/lumyn-results
```

## History

Every run is compared with the previous ones:

- **Since the last run**: new failures, fixed tests, tests still failing, new and removed tests.
- **Pass-rate trend** of the last runs.
- **Flaky score** per test: the share of recent runs in which it was unstable — it passed only after a retry, or it
  went back and forth between passing and failing. A bug introduced or fixed (a single change) does not count.
- **Became slower**: tests much slower than their usual (median) duration.

History is **on by default** and kept in a local file, `.lumyn/history.json` in your project (the last 20 runs). It
works right away on your machine; add `.lumyn/` to `.gitignore`. A copy (`history.json`) is also written next to the
report.

```js
// any adapter (cypress-lumyn-reporter, playwright-lumyn-reporter, jest-lumyn-reporter, vitest-lumyn-reporter)
history: {
  storage: 'local', // where history is kept (the only storage for now; setting it also silences the CI warning)
  path: '.lumyn/history.json', // default
  maxRuns: 20, // default
},
// or `history: false` to turn it off
```

### History in CI

A CI job starts from a clean machine, so the history file must be kept between runs. When Lumyn runs in CI and
`history.storage` was not set, it prints a warning pointing here. Keep the `.lumyn` folder with your CI cache and set
`history: { storage: 'local' }`:

```yaml
# GitHub Actions — restore the latest history of the branch (a new branch starts from main's), save the new one
- uses: actions/cache@v6
  with:
    path: .lumyn
    key: lumyn-history-${{ github.ref_name }}-${{ github.run_id }}
    restore-keys: |
      lumyn-history-${{ github.ref_name }}-
      lumyn-history-main-
- run: npx cypress run
```

```yaml
# GitLab CI
e2e:
  script: npx playwright test
  cache:
    key: lumyn-history-$CI_COMMIT_REF_SLUG
    paths: [.lumyn/]
    when: always
```

```yaml
# CircleCI
- restore_cache:
    keys:
      - lumyn-history-{{ .Branch }}-
      - lumyn-history-main-
- run: npx playwright test
- save_cache:
    key: lumyn-history-{{ .Branch }}-{{ .BuildNum }}
    paths: [.lumyn]
    when: always
```

```yaml
# Azure DevOps
- task: Cache@2
  inputs:
    key: 'lumyn-history | "$(Build.SourceBranchName)" | "$(Build.BuildId)"'
    restoreKeys: 'lumyn-history | "$(Build.SourceBranchName)"'
    path: .lumyn
- script: npx jest
```

On Jenkins the workspace usually persists between builds of the same job, so the local file keeps working.

Good to know: CI caches can expire (on GitHub, after 7 days without use) — history then simply starts again, and
the report keeps working.

### Per branch or for the whole project?

Lumyn itself does not look at branches: it compares with the runs in the history file it finds. So the scope of the
history is decided by **where that file is kept**:

- **On your machine** there is one history for the project folder, whatever branch you are on. Switching branches
  and running tests adds to the same history, so "since the last run" may show differences that come from the branch
  switch. Each run records its branch and commit (in CI), visible when hovering the trend bars.
- **In CI** the scope is the **cache key**. The examples above include the branch, so **each branch has its own
  history** — recommended: "new failure" and "fixed" then compare runs of the same code line, and an experimental
  branch does not pollute `main`'s trend. The second restore key lets a new branch start from `main`'s history.
- **One history for everything**: use a key without the branch (e.g. `lumyn-history-${{ github.run_id }}` with
  `restore-keys: lumyn-history-`). On GitHub Actions a branch can only read caches from itself and the default branch,
  so a shared history across all branches is not fully possible there; other providers vary.

Merging machines with the CLI? Turn history off in the adapters (`history: false`) and let the merge step keep it:
`npx lumyn generate -r … --history .lumyn/history.json`.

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

### Failures with the same cause

Failed tests that share a cause are grouped in the report ("3 tests failed with this error — fixing one probably
fixes them all"), and the test list can be filtered by group. Two failures share a cause when they have the same kind
of failure, the same message once numbers and ids are ignored (`expected 5.5` and `expected 7.1` look alike), and the
same failing line of code. Typical groups: the same test failing in several browsers, or many tests broken by one
shared helper or page object. Use `groupFailures(specs)` in your own tooling.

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
