# lumyn

Lumyn is a test report that tells you **why** a test failed. It is written for developers and QA, and also for
teammates who don't write tests. The report is a single HTML file you open with a double click, no server needed.

This is the core package: the results format, the report generator, the report UI and the `lumyn` CLI. To collect
results, add the adapter for your test framework:

| Framework        | Adapter                                                |
| ---------------- | ------------------------------------------------------ |
| Cypress 16+      | [`cypress-lumyn-reporter`](../cypress/README.md)       |
| Playwright 1.42+ | [`playwright-lumyn-reporter`](../playwright/README.md) |
| Jest 29+         | [`jest-lumyn-reporter`](../jest/README.md)             |
| Vitest 5+        | [`vitest-lumyn-reporter`](../vitest/README.md)         |

The adapters already depend on `lumyn` and build the report on their own when the run ends. Lumyn needs Node.js 22
or later.

The report folder holds `index.html` and, next to it, an `attachments` folder with the screenshots, videos and
traces. To share a report, send or publish the whole folder.

## CLI

```bash
npx lumyn generate --results lumyn-results --output lumyn-report --title "Nightly" --open
npx lumyn generate -r lumyn-results --history .lumyn/history.json   # compare with previous runs
npx lumyn open lumyn-report
```

If your tests run on several CI machines, or with more than one framework, pass every results folder and you get a
single report. Specs split across shards are put back together, and attachment names never clash. When the same
Cypress suite ran in several browsers, each browser keeps its own results and the test list can be filtered by
browser, so a failure on Firefox is never hidden by a pass on Chrome.

```bash
npx lumyn generate -r machine-1/lumyn-results -r machine-2/lumyn-results -r playwright/lumyn-results
```

## History

Each run is compared with the previous ones, inside the report of the current run. You don't have to open older
reports and compare them by hand. The report shows:

- what changed since the last run: new failures, fixed tests, tests still failing, new and removed tests;
- the pass-rate trend of the last runs. A run made in CI is a link to its build, where the report of that run is
  kept as an artifact;
- for each test, its last runs: result, duration and, when it failed, the error. A failure is marked as a new error,
  the same error as the run before, or a different one. Two errors are the same when they are the same kind of
  failure with the same message once numbers and ids are ignored;
- a flaky score for each test, which is the share of recent runs in which the test was unstable (it passed only after
  a retry, or it kept going back and forth between passing and failing). A single change, like a bug being introduced
  or fixed, doesn't count;
- tests that got much slower than their usual (median) duration.

History is on by default. It is kept in `.lumyn/history.json` inside your project, with the last 20 runs, so it works
right away on your machine. For each test and run it stores the result, the duration and, for failures, a short error
message (up to 200 characters). Screenshots, videos and steps of older runs are not kept. Add `.lumyn/` to your `.gitignore`. A copy named `history.json` is also written next to
the report.

```js
// in any adapter (cypress-lumyn-reporter, playwright-lumyn-reporter, jest-lumyn-reporter, vitest-lumyn-reporter)
history: {
  storage: 'local', // where history is kept: the only option for now (setting it also silences the CI warning)
  path: '.lumyn/history.json', // default
  maxRuns: 20, // default
},
// or `history: false` to turn it off
```

### History in CI

A CI job starts on a clean machine, so the history file has to be kept from one run to the next. If Lumyn runs in CI
and `history.storage` is not set, it prints a warning with a link to this section. Keep the `.lumyn` folder in your CI
cache and set `history: { storage: 'local' }`:

```yaml
# GitHub Actions: restore the latest history of the branch (a new branch starts from main's), then save the new one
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

On Jenkins the workspace usually stays between builds of the same job, so the local file keeps working.

CI caches can expire (on GitHub, after 7 days without use). When that happens the history starts over and the report
keeps working.

### Per branch or for the whole project?

Lumyn doesn't look at branches. It compares the run with whatever is in the history file it finds, so the scope of
the history depends on where that file is kept.

On your machine there is one history for the project folder, whatever branch you are on. If you switch branches and
run the tests, the results go into the same history, and "since the last run" may show differences that come from the
branch switch. Each run stores its branch and commit (in CI), which you can see by hovering over the trend bars.

In CI the scope comes from the cache key. The examples above include the branch, so each branch gets its own history.
That's what we recommend: "new failure" and "fixed" then compare runs of the same line of work, and an experimental
branch doesn't mess up the trend of `main`. The second restore key lets a new branch start from `main`'s history.

For a single history shared by all branches, use a key without the branch (for example
`lumyn-history-${{ github.run_id }}` with `restore-keys: lumyn-history-`). Keep in mind that on GitHub Actions a branch
can only read caches from itself and from the default branch, so a history shared by every branch isn't fully
possible there. Other providers have their own rules.

### Running part of the suite

You can run one file, or a few tests, without confusing the history. Each test is compared with the last run that
included it, so the tests you left out don't show up as removed now and as new in the next full run. A test counts
as removed only when its file ran again and the test is no longer in it.

A run of part of the suite is still one entry in the trend, with fewer tests. That matters when the suite is split
across CI machines or shards: by default each machine would add its own entry. In that setup, turn history off in
the adapters (`history: false`) and let the step that merges the machines keep it:
`npx lumyn generate -r … --history .lumyn/history.json`.

## Using it in CI

Lumyn runs inside your test framework and only writes files (`lumyn-results/` and `lumyn-report/`), so it behaves the
same on your machine and on any CI provider. Keep `lumyn-report/` as a build artifact: anyone can download it and open
`index.html` with a double click.

On GitHub Actions, GitLab CI, Jenkins, CircleCI, Azure DevOps, Bitbucket Pipelines, Buildkite and TeamCity the report
header also shows the branch, the commit and a link to the build.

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

On Jenkins, archive the folder with `archiveArtifacts artifacts: 'lumyn-report/**', allowEmptyArchive: true`. If you
open it through the _HTML Publisher_ plugin, Jenkins' default Content Security Policy blocks JavaScript and the page
stays blank (this happens with other single-page reports too). The best fix is to set up a
[Resource Root URL](https://www.jenkins.io/doc/book/security/user-content/#resource-root-url), which serves those
files from a separate domain without that restriction. You can also download the artifact and open it on your
machine. Relaxing `hudson.model.DirectoryBrowserSupport.CSP` works as well, but it weakens Jenkins' protection for
every archived file.

With parallel machines or shards, upload the `lumyn-results/` folder of each machine and merge them in a final job
with `npx lumyn generate -r results-1 -r results-2 …` (see the CLI section).

## Why it failed

Each failed attempt gets a category, worked out from the error and explained in plain words in the report:
`assertion`, `element` (not found, not visible or not clickable), `timeout`, `app-error` (an uncaught exception in the
application), `network` and `other`. `categorizeFailure(error)` is exported if you want to use it in your own tools.

### Failures with the same cause

Failed tests that share a cause are shown together in the report ("3 tests failed with this error. Fixing one
probably fixes them all."), and the test list can be filtered by that group. Two failures share a cause when they are
the same kind of failure, have the same message once numbers and ids are ignored (`expected 5.5` and `expected 7.1`
count as the same), and fail on the same line of code. The usual cases are the same test failing in several
browsers, and many tests broken by one shared helper or page object. `groupFailures(specs)` is exported too.

## Writing an adapter

Any test framework can produce a Lumyn report. Collect the results and use the core API:

```ts
import { ResultsWriter, SCHEMA_VERSION, writeReport } from 'lumyn';

const writer = new ResultsWriter('lumyn-results');
writer.prepare(); // removes previous results
writer.writeSpec({ schemaVersion: SCHEMA_VERSION /* … LumynSpecResult */ });
writer.writeRun({ schemaVersion: SCHEMA_VERSION /* … LumynRunInfo */ });
writeReport({ resultsDir: 'lumyn-results', outDir: 'lumyn-report' });
```

All the types (`LumynSpecResult`, `LumynTest`, `LumynAttempt`, `LumynStep` and the rest) are exported from `lumyn`.

Every file carries a `schemaVersion`. Results or history written by a newer version of Lumyn than the one generating
the report are left alone, with a warning, instead of being read in a format this version doesn't know.

A few helpers are there for adapters as well. `codeFrameFromSource(file, line, column)` builds the code snippet around
a line from the source file. `locationInStack(stack, file)` finds the failing line of a test file in a stack trace.
`categorizeFailure(error)` explains a failure, `metaFromAnnotations(...)` turns annotations into metadata, and
`createRuntimeApi(emit)` gives tests the `meta`, `step` and `attach` functions used by the Jest and Vitest adapters.
