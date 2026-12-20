# @lumyn/core

Lumyn is a test report that tells you **why** a test failed. It is written for developers and QA, and also for
teammates who don't write tests. The report is a single HTML file you open with a double click, no server needed.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/overview.png)

This is the core package: the results format, the report generator, the report UI and the `lumyn` CLI. To collect
results, add the adapter for your test framework:

| Framework        | Adapter                                          |
| ---------------- | ------------------------------------------------ |
| Cypress 16+      | [`@lumyn/cypress`](../cypress/README.md)         |
| Playwright 1.42+ | [`@lumyn/playwright`](../playwright/README.md)   |
| WebdriverIO 10+  | [`@lumyn/webdriverio`](../webdriverio/README.md) |
| Jest 29+         | [`@lumyn/jest`](../jest/README.md)               |
| Vitest 5+        | [`@lumyn/vitest`](../vitest/README.md)           |

The adapters already depend on `@lumyn/core` and build the report on their own when the run ends. Lumyn needs Node.js 22
or later. To use the `lumyn` command with pnpm or Yarn 2 and later, also add `@lumyn/core` to your `devDependencies`:
they only expose the commands of direct dependencies.

How Lumyn compares with Allure, Mochawesome, the Playwright HTML report, Cypress Cloud and ReportPortal is in
[a table in the repository's README](https://github.com/laerteneto/lumyn-reporter#how-lumyn-compares).

The report folder holds `index.html` and, next to it, an `attachments` folder with the screenshots, videos and
traces, `report.json` with the same data, and `failures.md` with the failures written for an AI assistant (see
[Handing failures to your AI assistant](#handing-failures-to-your-ai-assistant)). To share a report, send or publish
the whole folder.

The report has three tabs: Overview (the release verdict, what changed since the last run and the failures),
Insights (the trend of the last runs and the rankings: most unstable, slowest, by tag and by feature) and Run (the
spec files and the environment). The list of tests stays on the left, and a click on a test opens its details.

In this page:

- [CLI](#cli)
- [Health score and quality gates](#health-score-and-quality-gates)
- [Quarantine](#quarantine)
- [History](#history)
- [Using it in CI](#using-it-in-ci)
- [Why it failed](#why-it-failed): the timeline, the replay, the likely cause and the test practices
- [Exporting to PDF and CSV](#exporting-to-pdf-and-csv)
- [Accessibility](#accessibility)
- [Writing an adapter](#writing-an-adapter)

## CLI

```bash
npx lumyn generate --results lumyn-results --output lumyn-report --title "Nightly" --open
npx lumyn generate -r lumyn-results --history .lumyn/history.json   # compare with previous runs
npx lumyn generate -r lumyn-results --history-storage git           # same, with the history kept in git
npx lumyn open lumyn-report
npx lumyn gate lumyn-report                                          # exits with 1 when the traffic light is red
npx lumyn comment lumyn-report                                       # summary on the pull request (GitHub Actions)
npx lumyn generate -r lumyn-results --quarantine config/quarantine.json   # another quarantine file
```

If your tests run on several CI machines, or with more than one framework, pass every results folder and you get a
single report. Specs split across shards are put back together, and attachment names never clash. When the same
Cypress suite ran in several browsers, each browser keeps its own results and the test list can be filtered by
browser, so a failure on Firefox is never hidden by a pass on Chrome. With more than one framework, the files of
each framework are listed together.

```bash
npx lumyn generate -r machine-1/lumyn-results -r machine-2/lumyn-results -r playwright/lumyn-results
```

## Health score and quality gates

The top of the report answers the question people outside the test team ask first: can we release? It leads with a
traffic light and a health score from 0 to 100 ("How is it calculated?" explains it in place), followed by the run in
numbers. The overview lists the reasons behind the verdict ("Release checks", with the tests that block it) and the
features that have failures.

### How the health score is calculated

The health score is the pass rate of the run, with two adjustments:

- Tests count by their severity. Each level counts twice as much as the one below it, so a failed blocker test hurts
  the score as much as four failed normal tests.
- A flaky test (failed, then passed on a retry) counts half. It passed, but you can't fully trust it.

| Severity           | Weight |
| ------------------ | ------ |
| `blocker`          | 4      |
| `critical`         | 2      |
| `normal` (or none) | 1      |
| `minor`            | 0.5    |
| `trivial`          | 0.25   |

```text
score = 100 × (weight of passed tests + half the weight of flaky tests) / (weight of all tests that ran)
```

Skipped tests don't count, since they didn't run, and neither do tests in [quarantine](#quarantine). The result is rounded down, so a run with a failure never shows 100.
If no test sets a severity, the score is the pass rate with flaky tests counting half.

An example with 100 tests: 94 passed, 4 were flaky and 2 failed. If all of them are `normal`, the score is
(94 + 4 × 0.5) / 100 = 96. If one of the failed tests is a `blocker`, that test weighs 4 instead of 1, and the score
drops to (94 + 2) / (99 + 4) = 93.

You set the severity of a test with the adapter's metadata: `cy.lumyn({ severity: 'blocker' })` in Cypress, an
annotation in Playwright and `lumyn.meta({ severity: 'blocker' })` in WebdriverIO, Jest and Vitest (see each
adapter's README).

### The traffic light

| Light                    | When                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| 🔴 Not ready for release | A `blocker` or `critical` test failed, a spec file could not run, or the health score is below 80 |
| 🟡 Release with care     | Another test failed, the health score is below 95, or no test ran                                 |
| 🟢 Ready for release     | Nothing failed and the health score is 95 or more                                                 |

The report lists every rule that kept the run from green. You can change the limits with the `gates` option of any
adapter, or with flags of the CLI:

| Option               | CLI flag                       | Default                   | What it does                                      |
| -------------------- | ------------------------------ | ------------------------- | ------------------------------------------------- |
| `greenScore`         | `--green-score <n>`            | `95`                      | Lowest health score for green                     |
| `yellowScore`        | `--yellow-score <n>`           | `80`                      | Lowest health score for yellow, below it is red   |
| `blockingSeverities` | `--blocking-severities <list>` | `['blocker', 'critical']` | A failed test with one of these severities is red |
| `gates: false`       | `--no-gates`                   |                           | Leaves the traffic light out, keeps the score     |

```js
// in any adapter's options
gates: { greenScore: 90, blockingSeverities: ['blocker'] },
```

### Failing the build on red

Your test framework already fails the CI job when any test fails. To make the traffic light the rule instead, let
the test step go on after failures and add `lumyn gate` after it. It reads the generated report, prints the reasons
and exits with 1 when the light is red (`--fail-on yellow` fails on yellow too):

```yaml
# GitHub Actions
- run: npx cypress run --browser chrome
  continue-on-error: true
- run: npx lumyn gate lumyn-report
```

```text
RED: not ready for release · health score 37
  ✗ 2 tests with a blocking severity (blocker, critical) failed
  ✗ health score 37 is below 80
  ! 1 other test failed
```

## Quarantine

Some failures are known and shouldn't block a release today: a flaky test waiting for a fix, a bug that is already
reported, a test server that is down. Put the test in quarantine and it keeps running and showing in the report, but
it stops counting in the health score and the traffic light.

Create `lumyn.quarantine.json` in the root of your project, next to `package.json`, and commit it:

```json
{
  "tests": [
    {
      "file": "cypress/e2e/cart.cy.js",
      "test": "Shopping cart › Checkout › applies the vip20 code",
      "reason": "The vip20 code is being changed by the pricing team.",
      "kind": "product",
      "issue": "https://github.com/acme/shop/issues/128",
      "until": "2027-01-31"
    }
  ]
}
```

| Field    | Required | What it is                                                                                   |
| -------- | -------- | -------------------------------------------------------------------------------------------- |
| `file`   | yes      | The spec file, as the report shows it (relative to the project)                              |
| `test`   | yes      | The full title: the suites and the test name joined by `›`, as the report shows it           |
| `reason` | no       | Why the test is in quarantine                                                                |
| `kind`   | no       | The kind of problem: `product` (a bug in the application), `test` or `environment`           |
| `issue`  | no       | Link to the issue that tracks it                                                             |
| `until`  | no       | Last day of the quarantine, as `YYYY-MM-DD`. Without it, it lasts until you remove the entry |

You don't have to type the entry: open a failed or flaky test in the report and click **Copy quarantine entry**. It
copies the entry with `file` and `test` filled in. Paste it under `tests` and write the reason.

What a quarantine does:

- The test doesn't count in the health score or in the traffic light, whatever its result. `lumyn gate` follows the
  traffic light, so it no longer fails the build because of that test.
- The test still runs and the numbers stay honest. The report shows it as failed, in grey and with a "quarantine"
  mark wherever it appears (the test list, the failures of the overview, the Run tab, the run comparison), with a
  filter in the test list and a panel with the reason, the kind of problem and the issue. The release checks list
  the failures in quarantine, the counts read "3 failed (1 in quarantine)", the number on the Overview tab and the
  red counts of the test list leave them out, the
  [pull request comment](#commenting-on-pull-requests) lists them apart, and `failures.md` marks them.
- An entry applies to its test in every browser or project.
- After the `until` day (it ends at midnight UTC) the test counts again, and the report says that the quarantine
  expired. This keeps the file from turning into a list of forgotten tests.
- When a quarantined test passes, the report suggests removing it from the file.
- An entry that matches no test of a spec file that ran gets a warning in the console and at the top of the report:
  the test was probably renamed or removed. A run of part of the suite doesn't complain about the files it left out.
- A mistake in the file never breaks the report. An entry without `file` or `test`, with an unknown `kind` or with a
  date that isn't `YYYY-MM-DD` is skipped with a warning.

Lumyn doesn't skip the test and doesn't change the exit code of your test framework: the test command still exits
with an error when a quarantined test fails. To let the traffic light decide instead, see
[Failing the build on red](#failing-the-build-on-red).

| Adapter option         | CLI flag              | What it does                                                  |
| ---------------------- | --------------------- | ------------------------------------------------------------- |
| `quarantine: '<file>'` | `--quarantine <file>` | Reads another file (the path is relative to the project root) |
| `quarantine: false`    | `--no-quarantine`     | Ignores the quarantine file                                   |

The quarantine is applied when the report is built. If you build it with `lumyn generate` (to merge CI machines, for
example), run the command from the project root or pass `--quarantine`. The flag can be repeated when the report
merges suites that each have their own file.

## History

Each run is compared with the previous ones, inside the report of the current run. You don't have to open older
reports and compare them by hand. The report shows:

- what changed since the last run: new failures, fixed tests, tests still failing, new and removed tests. The
  "Compared with" menu picks another run of the report instead, for example the last release or the last run where
  everything passed. The counts, the badges in the test list and the change filter follow that choice;
- the pass-rate trend of the last runs, in the Insights tab. Click a past run in the chart to compare with it, the
  same as picking it in the menu. For a run made in CI, a link next to the menu opens its build, where the report
  of that run is kept as an artifact;
- for each test, its last runs: result, duration and, when it failed, the error. A failure is marked as a new error,
  the same error as the run before, or a different one. Two errors are the same when they are the same kind of
  failure with the same message once numbers and ids are ignored;
- a flaky score for each test, which is the share of recent runs in which the test was unstable (it passed only after
  a retry, or it kept going back and forth between passing and failing). A single change, like a bug being introduced
  or fixed, doesn't count;
- tests that got much slower than their usual (median) duration.

History is on by default in the adapters. (`lumyn generate` only uses it with `--history <file>` or
`--history-storage git`.) It is kept in `.lumyn/history.json` inside your project, with the last 20 runs, so it works
right away on your machine. Add `.lumyn/` to your `.gitignore`. For each test and run the history stores the result,
the duration and, for failures, a short error message (up to 200 characters). Screenshots, videos and steps of older
runs are not kept. The report shows up to 30 runs (with the default local storage, the 20 it keeps plus the current
one), and a copy of them named `history.json` is written next to it.

```js
// in any adapter (@lumyn/cypress, @lumyn/playwright, @lumyn/webdriverio, @lumyn/jest, @lumyn/vitest)
history: {
  storage: 'local', // or 'git', see below. Setting it also silences the CI warning
  path: '.lumyn/history.json', // default, for 'local'
  maxRuns: 20, // default for 'local'; 100 per branch for 'git'
},
// or `history: false` to turn it off
```

With `history: false` nothing is read or saved, and the report has no trend, no "since the last run", no timeline of
the last runs of each test and no flaky score. Everything else in the report stays the same.

### History in CI

A CI job starts on a clean machine, so the history has to be kept somewhere from one run to the next. If Lumyn runs in
CI and `history.storage` is not set, it prints a warning with a link to this page. There are two ways:

- **In your repository** (`storage: 'git'`, recommended): permanent and free. The CI needs permission to push to the
  repository.
- **In the CI cache** (`storage: 'local'`): nothing to set up besides the cache, but caches expire, so the history
  starts over from time to time.

### Keeping the history in your repository

```js
// in any adapter's options
history: { storage: 'git' },
```

Each CI run is saved as a small JSON file in a branch of your own repository, `lumyn-history`, in a folder per code
branch:

```text
lumyn-history
├── main/
│   ├── 2026-12-08T10-40-35Z-1a2b3c4d5e6f.json
│   └── 2026-12-08T11-02-10Z-9e8d7c6b5a4f.json
└── feature_login-3f2a1b/
    └── 2026-12-08T11-15-42Z-0a1b2c3d4e5f.json
```

How it behaves:

- **Only CI saves runs.** When you run the tests on your machine, Lumyn reads the history of your branch to compare
  with, and pushes nothing. Your local experiments don't end up in the team's history.
- **Each branch has its own history.** A new branch starts from the history of the default branch: its first report
  is compared with `main`, and from then on with its own runs.
- **It cleans up after itself.** The last 100 runs of each branch are kept, and the history of a branch with no run
  for 90 days is removed. The default branch is never removed.
- **It never breaks your tests.** If git is missing, the push is refused or the network fails, Lumyn prints a warning
  and the report is generated without the update.
- **Your checkout is left alone.** Lumyn doesn't check out the branch or touch your files: it writes the commit with
  git's low-level commands and pushes it. Several jobs can save at the same time: each run has its own file, and a job
  that pushes second fetches the branch again and retries.
- **The branch stays.** It lives next to your code branches for good and is never merged. Deleting it starts the
  history over.
- **The files are plain JSON.** Read one with `git show origin/lumyn-history:main/<file>` after a `git fetch`.

| Option            | Default                                                 | What it does                                              |
| ----------------- | ------------------------------------------------------- | --------------------------------------------------------- |
| `branch`          | `lumyn-history`                                         | Branch that holds the history                             |
| `remote`          | `origin`                                                | Remote to read from and push to                           |
| `baseBranch`      | the default branch (`main` or `master` if not detected) | Branch whose history a new branch starts from             |
| `maxRuns`         | `100`                                                   | Runs kept per branch                                      |
| `removeAfterDays` | `90`                                                    | Days without a run before a branch's history is removed   |
| `push`            | `true` in CI, `false` elsewhere                         | Save this run. Set `false` to only compare on some CI job |

The options can be combined. For example, a nightly QA job that keeps its own history in another branch, with fewer
runs, and a pull request job that compares with it without saving anything:

```js
// nightly QA job
history: { storage: 'git', branch: 'qa-history', maxRuns: 50, removeAfterDays: 30 },

// pull request job: compares with the QA history, saves nothing
history: { storage: 'git', branch: 'qa-history', push: false },
```

The commits are made by "Lumyn" and their message ends with `[skip ci]`. The branch has no CI configuration file, so
pushing to it doesn't start a pipeline.

#### Letting the CI push

Give the job write access to the repository contents. `actions/checkout` keeps its credentials
for later git commands by default, so nothing else is needed:

```yaml
jobs:
  e2e:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v7
      # … set up Node and install your dependencies and browsers
      - run: npx playwright test
```

Pull requests from forks get a read-only token: those runs are compared with the history and not saved, with a
warning. Pushes made with the default `GITHUB_TOKEN` don't start other workflows.

If a branch protection rule matches every branch (`*`), allow the CI to push to `lumyn-history`, or choose another
`branch` that the rule doesn't cover.

### Keeping the history in the CI cache

Keep the `.lumyn` folder in your CI cache and set `history: { storage: 'local' }`:

```yaml
# GitHub Actions: restore the latest history of the branch (a new branch starts from main's), then save the new one
- uses: actions/cache/restore@v6
  with:
    path: .lumyn
    key: lumyn-history-${{ github.ref_name }}-${{ github.run_id }}
    restore-keys: |
      lumyn-history-${{ github.ref_name }}-
      lumyn-history-main-
- run: npx cypress run --browser chrome
- uses: actions/cache/save@v6
  if: always() # a run with failed tests has to be saved too
  with:
    path: .lumyn
    key: lumyn-history-${{ github.ref_name }}-${{ github.run_id }}
```

The two steps are separate on purpose: `actions/cache` alone only saves the cache when the job passes, so the history
would hold green runs only.

CI caches can expire (on GitHub, after 7 days without use). When that happens the history starts over and the report
keeps working.

### Keeping it somewhere else

Lumyn has no integration with S3, Azure Blob or a file server, and doesn't need one: the history is a single file.
Download it before the tests and upload it after them, with `storage: 'local'`:

```bash
aws s3 cp s3://my-bucket/lumyn/history.json .lumyn/history.json || true   # the first run has no file yet
npx playwright test || failed=1                                           # go on when tests fail
aws s3 cp .lumyn/history.json s3://my-bucket/lumyn/history.json
exit ${failed:-0}
```

Use one file per branch (for example `lumyn/history-$BRANCH.json`) if you want each branch to have its own history.

### Per branch or for the whole project?

With `storage: 'git'` each branch has its own history, as described above.

With `storage: 'local'` Lumyn doesn't look at branches. It compares the run with whatever is in the history file it
finds, so the scope of the history depends on where that file is kept.

On your machine there is one history for the project folder, whatever branch you are on. If you switch branches and
run the tests, the results go into the same history, and "since the last run" may show differences that come from the
branch switch. Runs made on your machine store no branch. Runs made in CI do: it shows when you hover over a bar of
the trend and in the "Compared with" menu, so you can pick a run of the branch you care about.

In CI the scope comes from the cache key. The examples above include the branch, so each branch gets its own history.
That's what we recommend: "new failure" and "fixed" then compare runs of the same line of work, and an experimental
branch doesn't mess up the trend of `main`. The second restore key lets a new branch start from `main`'s history.

For a single history shared by all branches, use a key without the branch (for example
`lumyn-history-${{ github.run_id }}` with `restore-keys: lumyn-history-`). Keep in mind that on GitHub Actions a branch
can only read caches from itself and from the default branch, so a history shared by every branch isn't fully
possible there.

### Several test suites in one project

The history belongs to the project, not to the test framework. If one project produces more than one report, for
example Playwright for end-to-end tests and Jest for unit tests, both reports use the same history by default: the
`lumyn-history` branch with `storage: 'git'`, or `.lumyn/history.json` with `storage: 'local'`. The tests don't get
mixed up, since each one has its own id, but the pass-rate trend mixes the runs of both suites, and a run of one suite
sits between runs of the other.

Give each suite its own history to keep them apart:

```js
// e2e (Playwright): the default history
history: { storage: 'git' },

// unit tests (Jest or Vitest): a history of their own
history: { storage: 'git', branch: 'lumyn-history-unit' },
// or, with the local storage
history: { path: '.lumyn/history-unit.json' },
```

A report that merges every suite (`lumyn generate -r e2e-results -r unit-results`) counts as one more suite: give it
a history of its own as well, for example `--history-storage git --history-branch lumyn-history-all`.

### Running part of the suite

You can run one file, or a few tests, without confusing the history. Each test is compared with the last run that
included it, so the tests you left out don't show up as removed now and as new in the next full run. A test counts
as removed only when its file ran again and the test is no longer in it.

A run of part of the suite is still one entry in the trend, with fewer tests. That matters when the suite is split
across CI machines or shards: by default each machine would add its own entry. In that setup, turn history off in
the adapters (`history: false`) and let the step that merges the machines keep it:

```bash
npx lumyn generate -r machine-1/lumyn-results -r machine-2/lumyn-results --history-storage git
npx lumyn generate -r machine-1/lumyn-results -r machine-2/lumyn-results --history .lumyn/history.json   # or a local file
```

`--history-branch <name>` changes the branch used by `--history-storage git`. On GitHub Actions, run that merge job with
`if: ${{ !cancelled() }}` rather than `if: always()`: it still runs when tests fail, but a cancelled run doesn't save
a history entry with only the machines that finished.

## Using it in CI

Lumyn is tested and supported on GitHub Actions. It runs inside your test framework and only writes files
(`lumyn-results/` and `lumyn-report/`), so it should work on other CI providers too, but that is not tested: see
[Other CI providers](../../docs/other-ci-providers.md) for untested examples to start from.

Keep `lumyn-report/` as a build artifact: anyone can download it and open `index.html` with a double click. On GitHub
Actions the report header also shows the branch, the commit and a link to the build.

```yaml
# GitHub Actions
- run: npx cypress run --browser chrome # or: npx playwright test
- uses: actions/upload-artifact@v7
  if: always() # keep the report when tests fail
  with:
    name: lumyn-report
    path: lumyn-report
```

With parallel machines or shards, upload the `lumyn-results/` folder of each machine and merge them in a final job
with `npx lumyn generate -r results-1 -r results-2 …` (see the CLI section).

### Publishing the latest report

To open the report of the default branch at a fixed link, publish the `lumyn-report/` folder with GitHub Pages. Pages sites are often public: check who can see them before publishing screenshots of your application.

```yaml
# GitHub Actions. In Settings › Pages, choose "GitHub Actions" as the source.
jobs:
  e2e:
    runs-on: ubuntu-latest
    permissions:
      contents: write # history in git
    steps:
      - uses: actions/checkout@v7
      # … set up Node and install your dependencies and browsers
      - run: npx playwright test
      - uses: actions/upload-pages-artifact@v4
        if: always() && github.ref == 'refs/heads/main'
        with:
          path: lumyn-report
  # A job of its own: the Pages environment only accepts the default branch, and the tests run on every branch.
  publish:
    needs: e2e
    if: ${{ !cancelled() && github.ref == 'refs/heads/main' }}
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/deploy-pages@v4
        id: deploy
```

Only the latest report is online. Older ones stay with their CI builds: pick a past run in the report's trend and
the link next to the "Compared with" menu opens its build.

### Commenting on pull requests

`lumyn comment` posts a summary of the report on the pull request, so reviewers see the result without opening the
report. It shows the traffic light with its reasons, the counts, what changed since the last run (new failures and
fixed tests, when the report has a history), up to ten failed tests with the kind of failure and the likely cause,
and folded lists of the failure groups, the failures in [quarantine](#quarantine), the fixed tests and the flaky
tests. It ends with a link to the report and
to the CI build.

![A pull request comment written by Lumyn: the release verdict, the counts and a table of failed tests with the likely cause of each](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/pr-comment.png)

Each run updates the same comment instead of adding a new one, so the pull request always shows the latest result.
The same text also goes to the summary page of the GitHub Actions job, which works on pushes to `main` and on pull
requests from forks too.

```yaml
# GitHub Actions
jobs:
  e2e:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write # lets the job comment on the pull request
    steps:
      - uses: actions/checkout@v7
      # … set up Node and install your dependencies and browsers
      - run: npx playwright test # or: npx cypress run --browser chrome
      - uses: actions/upload-artifact@v7
        id: upload
        if: always()
        with:
          name: lumyn-report
          path: lumyn-report
      - run: npx lumyn comment lumyn-report --report-url ${{ steps.upload.outputs.artifact-url }}
        if: always()
        env:
          GITHUB_TOKEN: ${{ github.token }}
```

`--report-url` is the link people click to open the report. The artifact URL downloads a zip with the report folder;
if you publish reports somewhere people can open them directly, such as GitHub Pages, pass that address instead.
Without it, the comment links only to the CI build.

| Flag                 | What it does                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `--report-url <url>` | Link to the report                                                                            |
| `--key <name>`       | One comment per key, updated on each run. Default: the report title                           |
| `--pr <number>`      | The pull request, for workflows whose event has none (`workflow_run`, `push`)                 |
| `--dry-run`          | Prints the comment instead of posting it. Outside GitHub Actions the command always does this |

If several jobs comment on the same pull request (end-to-end and unit tests, say), give their reports different titles
or pass a different `--key` to each, and each keeps its own comment.

The comment never fails the build. Without a token, on a run that is not for a pull request, or when GitHub refuses
the comment, the command prints a warning and exits with 0. Pull requests from forks get a read-only token, so they
only have the job summary. To fail the build on the traffic light, use [`lumyn gate`](#failing-the-build-on-red).

Test titles and error messages go into the comment as plain text: an `@name` or `#12` in them does not notify anyone
or link an issue. The comment is only for GitHub pull requests.

## Why it failed

Each failed attempt gets a category, worked out from the error and explained in plain words in the report:
`assertion`, `element` (not found, not visible or not clickable), `timeout`, `app-error` (an uncaught exception in the
application), `network` and `other`. `categorizeFailure(error)` is exported if you want to use it in your own tools.

### The timeline of a test

The report shows what happened in each attempt as one timeline: the steps (commands and actions, grouped by hook),
the requests the application made, the errors and warnings of its console, uncaught exceptions and screenshots, in
the order they happened. A failed request or a console error shows up right below the step that caused it, so you
don't have to match times between sections. The buttons above the timeline hide or show each kind, for example to
read only the requests.

![The timeline of a test in the dark theme: steps grouped by hook, with a console warning and a request between them](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/timeline.png)

Each item goes after the last step that started before it, and shows how long after the start of the attempt it
happened. What has no time recorded goes at the end, which is the case of the screenshots Playwright takes when a
test fails.

Requests show the method, the status, the URL and how long the answer took. Lumyn keeps every `fetch` and XHR call.
With Playwright and WebdriverIO it also keeps any other request (a page, a script, an image) that failed. Headers and bodies are
never stored, so tokens and personal data in them don't end up in the report. The URL is stored as it is, query
string included. Two labels may need a word:

- "answered by the test" (Cypress and WebdriverIO) marks a request that a `cy.intercept` stub or a WebdriverIO
  mock (`browser.mock(url).respond(...)`) answered, so it never reached a server;
- "no answer" means the test ended before the answer came. Cypress reports answers with a small delay, so a
  request that finishes right as the test ends can show this too. A test that waits for its requests
  (`cy.wait('@alias')`) always shows them complete.

A real 5xx, 401 or 403 answer before a failure also feeds the [likely cause](#likely-cause-and-suggested-fix), and
`failures.md` lists the requests that failed.

What each adapter captures:

| Adapter     | Console                                                                                  | Requests                     |
| ----------- | ---------------------------------------------------------------------------------------- | ---------------------------- |
| Cypress     | Yes                                                                                      | Yes (`fetch` and XHR)        |
| Playwright  | With [its fixture](../playwright/README.md#browser-console-requests-and-replay-optional) | With the same fixture        |
| WebdriverIO | Yes, where the browser has WebDriver BiDi                                                | Yes, with the same condition |
| Vitest      | Yes                                                                                      | No (there is no browser)     |
| Jest        | Not yet                                                                                  | No (there is no browser)     |

### Replay

When a Cypress, Playwright or WebdriverIO test fails, the report can play back what the page did during that attempt. Press
"Play the replay" in the test and watch it, or move through it one step at a time. The replay and the timeline work together: a button
on each row of the timeline takes the replay to that moment, and the row the replay is at stays marked.

![The replay of a failed test, moving through the steps of the test inside the report](https://raw.githubusercontent.com/laerteneto/lumyn-reporter/main/docs/images/replay.gif)

Two links help when you hand a failure to someone else. The copy button on a step of the timeline gives a link that
opens the report at that step, and the copy button of the player gives a link to that moment of the replay.

It is not a video. Lumyn records the HTML of the page and every change to it with
[rrweb](https://github.com/rrweb-io/rrweb), and the report rebuilds the page from that. A recording is small (a few
kilobytes for a simple page, since it is compressed), and you can inspect the rebuilt page with the developer tools
of your browser.

Like the rest of Lumyn, it runs on your machine and sends nothing anywhere. Each recording is a file in the
`attachments` folder of the report, and the player is `replay-player.js`, next to `index.html`. They load only when
you press play, so keep the report folder whole when you copy or publish it.

Every test is recorded, and only the attempts that failed keep their recording. Recording added about 1% to the
run time of our Cypress demo suite, about 3% to the Playwright one, which runs in three browsers, and about 10 ms
per test with WebdriverIO; a large page
that changes a lot costs more. The `replay` option of the adapter changes that:

| `replay`       | What it does                                                    |
| -------------- | --------------------------------------------------------------- |
| `'on-failure'` | Records every test, keeps the attempts that failed (default)    |
| `'always'`     | Keeps the recording of every attempt, so reports grow much more |
| `false`        | Records nothing                                                 |

What a recording holds, and what it leaves out:

- It holds what the page showed: its HTML, its text and what the test typed. Password fields are masked. If your
  pages show data you would not put in a report, set `replay: false`.
- Styles are stored inside the recording. Images and fonts are not: the replay loads them from their original
  addresses, so they show only while those addresses can be reached from where you open the report.
- The content of a `<canvas>` and of frames from another site is not recorded, and shows up empty.
- A recording stops at 50,000 events or about 25 MB before compression. The report says so when it happens.

Replay is available for Cypress, Playwright and WebdriverIO. Cypress records by itself, and so does WebdriverIO
where the browser has WebDriver BiDi (see [its README](../webdriverio/README.md#replay)). In Playwright the page is recorded by
the [optional fixture](../playwright/README.md#browser-console-requests-and-replay-optional), so tests that import
`test` from `@playwright/test` have no replay. The trace of Playwright is still there for a deeper look, and the
report shows the command that opens it.

### Likely cause and suggested fix

Each failed test also gets a likely cause and a suggested fix, shown at the top of the test in the report. **There is
no AI behind it, and it costs you nothing**: no API key, no account, no usage bill, no internet connection. It runs on
your machine (or your CI) when the report is generated, and nothing is sent anywhere.

It works with fixed rules over data Lumyn has already collected: the error and its category, the steps before the
failure, the console of the application, the requests it made, the history of the test and the failure groups. The
rules about the error are checked in the order of the table below and the first one that matches gives the cause.
The others add context, and any number of them can apply. Each rule has a fixed text, so the report shows the same
suggestion for the same signal, with what the rule saw (the console error, the request, the selector, the expected
and received values) next to it.

| Rule                       | Signal it looks at                                                                                                                                                                         | What it suggests                                                                                                                                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-exception`            | An uncaught exception of the application before the failure                                                                                                                                | Fix the error in the application code                                                                                                                                                                                                                                                    |
| `server-error`             | A 5xx answer in a request, the error or a console error                                                                                                                                    | Look at the server logs and the test data of that environment                                                                                                                                                                                                                            |
| `unauthorized`             | A 401 or 403 answer                                                                                                                                                                        | Check the login, an expired session or token, the test user's permissions                                                                                                                                                                                                                |
| `request-failed`           | A network error (`ECONNREFUSED`, `net::ERR_…`, `Failed to fetch`, other 4xx)                                                                                                               | Check that the application and its API are up and reachable from the test machine                                                                                                                                                                                                        |
| `element-covered`          | "covered by another element", "intercepts pointer events"                                                                                                                                  | Close or wait for the modal, banner or overlay on top instead of forcing the click                                                                                                                                                                                                       |
| `element-multiple`         | The selector matched several elements (strict mode violation)                                                                                                                              | Make the selector unique (`data-testid`, a role with its name, a parent)                                                                                                                                                                                                                 |
| `element-detached`         | The element was detached from the page                                                                                                                                                     | Find it again right before the action, after the page finishes updating                                                                                                                                                                                                                  |
| `element-disabled`         | The element was disabled                                                                                                                                                                   | Wait until it is enabled, or check what enables it                                                                                                                                                                                                                                       |
| `element-hidden`           | The element was not visible                                                                                                                                                                | Open the menu or section that holds it, or wait for the animation                                                                                                                                                                                                                        |
| `console-error`            | An error logged to the console before the failure                                                                                                                                          | Start from that error                                                                                                                                                                                                                                                                    |
| `element-after-navigation` | Element not found up to two steps after a visit, a reload or a change of URL, unless the test failed in every run of the history (then `element-missing`: a wait does not fail every time) | Wait for a sign that the new page is ready instead of a fixed time                                                                                                                                                                                                                       |
| `element-missing`          | Element not found in any other situation                                                                                                                                                   | Check the screenshot: update the selector, or find the step that left the page elsewhere                                                                                                                                                                                                 |
| `navigation-timeout`       | The page took too long to load                                                                                                                                                             | Check that the application is up and fast in that environment                                                                                                                                                                                                                            |
| `test-timeout`             | The whole test ran out of time                                                                                                                                                             | Look for a missing `await`, a callback never called, a promise that never settles                                                                                                                                                                                                        |
| `empty-value`              | An assertion that received an empty value                                                                                                                                                  | Check the step that should fill it, and use an assertion that waits                                                                                                                                                                                                                      |
| `wrong-value`              | An assertion that received another value                                                                                                                                                   | Decide whether the behavior changed on purpose (update the test) or is a bug                                                                                                                                                                                                             |
| `runtime-error`            | A `TypeError`, `ReferenceError` or similar thrown by the code under test (unit tests)                                                                                                      | Open the first stack frame in your code: missing test data, a mock, a changed object                                                                                                                                                                                                     |
| `timeout`                  | Any other timeout                                                                                                                                                                          | Find what the step waited for: wait for a clear signal, or raise that timeout                                                                                                                                                                                                            |
| `same-error`               | The test is in a failure group (context)                                                                                                                                                   | One shared cause: fix it once, starting from the simplest test                                                                                                                                                                                                                           |
| `browser-only`             | The same test passed in other browsers or projects of the same run (context)                                                                                                               | Look for what differs there: engine, screen size, browser APIs, timing                                                                                                                                                                                                                   |
| `failing-since`            | The history: failing in the last N runs, since a date and commit (context)                                                                                                                 | Look at what changed between the last run that passed and the first that failed                                                                                                                                                                                                          |
| `never-passed`             | The history: failed in every run it has, three or more (context)                                                                                                                           | Fix or remove it, so it stops hiding new failures. Never "remove" when the test is in quarantine (follow its issue), when the cause is `app-exception` or `server-error` (a product bug: an issue, or quarantine with the kind `product`), or when the test is a blocker or critical one |
| `unstable`                 | Passed on a retry, or a flaky score of 20% or more in the history (context)                                                                                                                | Timing or shared state: wait for conditions, give each test its own data                                                                                                                                                                                                                 |

Keep in mind that this is a likely cause, not a diagnosis. The rules see the signals around a failure, but they don't
read the logic of your code, so the suggestions are general and sometimes wrong. The report says so next to each
suggestion ("Suggested by automatic rules, no AI").

When you want a deeper look, hand the failure to the AI assistant you already use: "Copy for AI" and `failures.md`
(see [Handing failures to your AI assistant](#handing-failures-to-your-ai-assistant)) carry the error, the code, the
steps, the console, the history and this pre-analysis in a short, clean form, and a coding assistant can also read
your application code. Leaving the AI to the assistant you already have was a deliberate choice: it keeps Lumyn free
to use, with no costs for you or for the project. `causeHint(attempt)` and `analyzeFailures(report)` are exported if
you want the rules in your own tools, and `hintText(hint)` gives their texts.

### Failures with the same cause

Failed tests that share a cause are shown together in the report ("3 tests failed with this error. Fixing one
probably fixes them all."), and the test list can be filtered by that group. Two failures share a cause when they are
the same kind of failure, have the same message once numbers and ids are ignored (`expected 5.5` and `expected 7.1`
count as the same), and fail on the same line of code. The usual cases are the same test failing in several
browsers, and many tests broken by one shared helper or page object. `groupFailures(specs)` is exported too.

### Test practices to review

Some habits make tests slow or flaky long before they fail. Lumyn looks for three of them in the steps of every
Cypress, Playwright and WebdriverIO test, passed or failed, and lists what it finds in the test ("Test practices to review") and
in the Insights tab, with the tests that have the most at the top. Like the likely cause, **there is no AI behind it and
it costs nothing**: fixed rules run where the report is generated, and nothing is sent anywhere.

| Rule               | What it looks for                                                                                                                                                                                                          | What it suggests                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `fixed-wait`       | `cy.wait(500)`, `page.waitForTimeout(500)` or `browser.pause(500)`. `cy.wait('@alias')` is fine and is left alone                                                                                                          | Wait for what the test needs: an element, a text, a request                                        |
| `brittle-selector` | A selector that picks by position (`:nth-child`, `:nth-of-type`, `:eq`, `.nth(2)`), an absolute or indexed XPath, a class generated by the build (`css-1n3cb5v`, `sc-bdVaJa`, CSS modules) or a path of five parts or more | Select by role and name, label, text, or a `data-testid` / `data-cy` attribute                     |
| `near-timeout`     | A step that passed after 75% of the default timeout or more (Cypress commands: 4 s; Playwright `expect`: 5 s; WebdriverIO `expect` and `waitFor…`: your `waitforTimeout`)                                                  | Find what makes the step slow, or give it its own larger timeout instead of relying on the default |

A few details keep the noise down. A loop over items (`for (const item of await locator.all())`, which Playwright
reports as `.first()`, `.nth(1)`, `.nth(2)`) is not flagged, and neither are `.first()` and `.last()`. A Cypress
query whose assertion ran out of time reached the timeout instead of passing close to it, so it is not flagged
either. In a WebdriverIO selector only the CSS or XPath part is judged: a link text (`=Add to cart`), an
accessibility name (`aria/…`) or the text of `h1=Welcome to the shop` is not a path through the page. The same
finding in the retries of a test counts once.

The rules only see the steps, not your code or your configuration, so keep two limits in mind. `near-timeout`
compares with the default timeouts of Cypress and Playwright: if you raised them, a step it flags may still be far
from yours. (WebdriverIO steps carry the timeout they ran with, so there the comparison is with your own.) And Jest and
Vitest tests are not checked, since their steps are labels you write and not the commands the test ran. The findings
of a failed test also go into `failures.md` and "Copy for AI". `detectPractices(test, framework)`,
`checkPractices(report)` and `selectorIssue(selector)` are exported, and `practiceText(practice)` gives the texts.

### Handing failures to your AI assistant

Lumyn has no AI inside and calls no AI service, so it costs nothing and sends nothing anywhere. It does prepare the
failures for the assistant you already use (ChatGPT, Claude, Copilot, Cursor or any other), in two ways:

- **"Copy for AI"** on a failed or flaky test copies that failure as text, ready to paste. **"Copy all for AI"**, at
  the top of the failures in the overview, copies every failure of the run.
- **`failures.md`**, written next to the report on every run, has the same text for all the failures. Coding
  assistants read project files, so you can ask "read `lumyn-report/failures.md` and fix the failing tests". The
  assistant then sees your application code too, which is what it needs to propose a real fix.

Each failure carries what an assistant needs and leaves out the noise: the test name and file, the kind of failure,
the error with the useful lines of the stack (frames of the test framework itself are dropped), the code where it
failed, the likely cause found by the [automatic rules](#likely-cause-and-suggested-fix), the
[test practices to review](#test-practices-to-review), the last 15 steps up to
the failure, the errors and warnings from the application console, the screenshots and other files, the tests that
failed with the same cause, and the recent history of the test (for example "passed ×8, failed ×2", and whether the
error is new). The file also lists the spec files that could not run and the flaky
tests. When nothing failed, it says so, so an old file never describes failures that are already fixed.

`failuresMarkdown(report)` and `testFailureMarkdown(report, testId)` are exported if you want the same text in your
own tools.

## Exporting to PDF and CSV

The **Export** button at the top of the report takes the run out of it, for a release record, an email or a
spreadsheet. Both files are made in the browser, from the report you have open, so nothing is sent anywhere. They
follow the language the report is in, and are named after the report and the day the tests ran
(`lumyn-shop-2026-12-18`).

- **Summary in PDF** opens the print window of your browser: choose "Save as PDF" there (or print it). The summary
  has the verdict and the health score, the counts, the release checks, what changed since the last run, the spec
  files that could not run, the failures with their likely cause, and the tests in quarantine and the flaky ones.
  Each list shows up to 10 tests, new failures and the most severe first, and counts the rest, so it normally takes
  one or two pages. Printing the report with Ctrl+P (or ⌘P) gives the same summary.
- **All tests in CSV** downloads a table with one row per test, whatever the filters of the list, to open in Excel
  or Google Sheets. The columns are the result, test, suite, file, browser or project, severity, owner, feature,
  duration in milliseconds, attempts, change since the last run, failure reason, error, likely cause, quarantine and
  issue. A spec file that could not run has a row of its own. In Portuguese the columns are separated by `;`, which
  is what Excel expects on a computer set to Portuguese, and by `,` in English. A title that starts with `=`, `+`,
  `-` or `@` gets a `'` in front, so a spreadsheet never runs it as a formula.

For scripts, use `report.json` instead: it has all the data and does not change with the language.

## Accessibility

The people who open a report are not only the developer at a desk. It is also whoever is on call, a manager reading
a pull request comment on a phone, and anyone who uses a keyboard or a screen reader. The report is built to meet
WCAG 2.2 level AA for all of them.

- Every text has a contrast of at least 4.5:1 with its background (3:1 for large text), in the light and the dark
  theme. A browser test measures every visible text of the overview, its three tabs, a failed test and a failure in
  quarantine, in Chromium, Firefox and WebKit, so a change that lowers it fails CI.
- The whole report works with the keyboard. The first Tab reaches "Skip to the details". The list of tests is one
  tab stop: the arrow keys and `j`/`k` move in it, and the focus follows the selection. The Overview, Insights and
  Run tabs move with the arrow keys, Home and End. Opening a test takes the focus to its title, and Escape brings it
  back. `/` goes to the search and `f` shows only the failures. Every control has a visible focus ring.
- A screen reader can jump between named regions (the verdict, the list of tests, the details) and between
  headings, which go from a test's title to its error and then to the likely cause. A failed step of the timeline
  is announced as failed, the strip of past results is read as a sentence ("1 passed, 2 failed, in the last 3
  runs"), and the buttons of each row name their step.
- A status is never told by colour alone. Passed is a dot, failed a square, flaky a diamond and skipped a ring, and
  screen readers hear the status in words ("Failed (quarantine)" included). The selected test, the filters that are
  on and the sections that are open say so to assistive technology.
- Copying a failure is announced to screen readers, and smooth scrolling and movement on hover stop when the
  system asks for reduced motion.
- On a phone the list of tests folds into one bar, so the verdict and the failures come first, and nothing is wider
  than the screen.

What is not checked: no third party has audited the report, and its tests read the accessibility tree of the
browsers (in WebKit, the tree VoiceOver reads in Safari), not a session with VoiceOver, NVDA or JAWS. If something gets in your way, please
[open an issue](https://github.com/laerteneto/lumyn-reporter/issues).

## Writing an adapter

Any test framework can produce a Lumyn report. Collect the results and use the core API:

```ts
import { ResultsWriter, SCHEMA_VERSION, writeReport } from '@lumyn/core';

const writer = new ResultsWriter('lumyn-results');
writer.prepare(); // removes previous results
writer.writeSpec({ schemaVersion: SCHEMA_VERSION /* … LumynSpecResult */ });
writer.writeRun({ schemaVersion: SCHEMA_VERSION /* … LumynRunInfo */ });
writeReport({ resultsDir: 'lumyn-results', outDir: 'lumyn-report' });
```

All the types (`LumynSpecResult`, `LumynTest`, `LumynAttempt`, `LumynStep` and the rest) are exported from `@lumyn/core`.

Every file carries a `schemaVersion`. Results or history written by a newer version of Lumyn than the one generating
the report are left alone, with a warning, instead of being read in a format this version doesn't know.

A few helpers are there for adapters as well. `codeFrameFromSource(file, line, column)` builds the code snippet around
a line from the source file. `locationInStack(stack, file)` finds the failing line of a test file in a stack trace.
`categorizeFailure(error)` explains a failure, `metaFromAnnotations(...)` turns annotations into metadata, and
`createRuntimeApi(emit)` gives tests the `meta`, `step` and `attach` functions used by the WebdriverIO, Jest and Vitest adapters.
