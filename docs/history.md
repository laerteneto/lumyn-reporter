# Lumyn history

How the project got where it is: the phases, the decisions already made and why, and how each feature was
delivered. It moved here from `CLAUDE.md` and `PLAN.md` so they can stay short. The rules that still apply to every
task are in `CLAUDE.md`, and what is planned is in [PLAN.md](../PLAN.md). Read this file when the reason behind a
past decision matters, and add to it when a phase, a release or a decision is done.

## Where the project stands (Dec 2026)

**Lumyn was launched in Dec 2026, with version 0.11.1.** Phases 0 to 5, 7 (README images and comparison table) and
7.1 (no Electron) are done: the READMEs have the images of the interface and the comparison table, and nothing uses
Electron. Phase 6 has one adapter built after the launch (WebdriverIO, released with 0.14.0) and no date for the
others. Before the announcement came browser tests of the report's controls (filters, tabs, search, shortcuts,
theme, a merged report, a narrow screen) and a last read of the READMEs as someone who arrives from the
announcement, which added a quick start and fixed the CI examples.

There is no planned phase after the launch. What comes next is chosen from the Future roadmap of PLAN.md, by what
users ask for in issues and by what real use shows. Each of the 23 features in PLAN.md ends with its status (done,
a phase, or no date).

The launch was first recommended for the end of Phase 3, with the replay as the first big release after it. The
user chose to finish Phases 4 and 5 first, so the announcement shows the replay, the PR comment and the quarantine.
Releases are automated (release-please, see Repository automation), the collection overhead is measured (see
[Collection overhead measurements](#collection-overhead-measurements)) and the `git` history storage is checked on
GitHub Actions by this repository's own CI.

Before the announcement (done): the `git` history push is checked on GitHub Actions by the `merged-report` job of
this repository's CI (it writes to `lumyn-history`). Releases are automated with release-please. The collection
overhead was measured (Dec 2026) and is under 5%, the replays included (WebdriverIO: about 10 ms per test, almost
all of it the recording for the replay). The browser tests of the report's controls and the last read of the
READMEs are done (Dec 2026), and the announcement followed.

## Progress by phase

- **Phase 0: done.**
- **Phase 1: done.** Automated tests (Vitest), CI with a browser matrix plus report verification and a merged
  report, Cypress on WebKit, `composeOn` (several listeners per event in Cypress), metadata (severity, owner,
  description, issue/TMS links), custom attachments, browser console in Playwright (fixture), failure categories
  ("Why did it fail"), filters (tag, severity, browser, reason), charts (reasons, slowest, by tag, duration per
  spec), merging several folders and frameworks, quality gates (ESLint, Prettier, markdownlint, TypeScript in tests
  and demos, Husky, lint-staged, Conventional Commits) and demos that mix JavaScript and TypeScript.
  Green CI on GitHub, parameters for data-driven tests, epic › feature › story (like Allure's "Behaviors") with
  results and a filter by feature, custom steps in Cypress (`cy.lumynStep`, also grouped in the Command Log), custom
  environment info, CI detection and a CI usage guide (other providers were dropped in Dec 2026, see
  [GitHub Actions only](#github-actions-only)).
- **Phase 2: done.** `@lumyn/jest` (Jest 29+) and `@lumyn/vitest` (Vitest 5+) adapters with
  attempts/retries and flaky detection, errors with a code snippet built from the source file, colored diff, console
  (Vitest), an optional `lumyn.meta / step / attach` API shared by both, JS and TS demos, tests and CI jobs. The core
  gained `codeFrameFromSource`, `createRuntimeApi` and keeping specs from different frameworks apart when merging.
  The adapters for Jest and Vitest came right after Phase 1, with the names `@lumyn/jest` and `@lumyn/vitest`
  confirmed by the user.
- **Phase 3: done.** History across runs with local storage by default (`.lumyn/history.json`, 20 runs), "since
  the last run" (new failures, fixed, still failing, new, removed), pass rate trend, flaky score (a retry, or a
  result that flips and flips back; a single fix or regression doesn't count), tests that got slower, a filter by
  change, the CI warning and documentation (including the CI cache). Failure groups for failures with the same cause
  (failure type + normalized message + code line), with a section in the summary and a filter. The per-test
  timeline of the last runs (result, duration and the error of each failure, marked as new, same or different) and
  the link from each run to its CI build. The `git` storage for the history (a `lumyn-history` branch, one file per
  run, saved from CI only, cleanup, retry on push conflicts, also in the CLI), the 30-run limit in the report, and
  the recipes for custom storage and for publishing the report. The "Compared with" menu, to compare the run with
  any past run the report embeds. The Executive View with the health score, the traffic light, the quality gates
  and `lumyn gate`.
- **Review in the middle of Phase 3 (Dec 2026).** Fixed: merging Cypress runs from several browsers kept only the
  most recent result of each test (now each browser keeps its results and becomes a filter); a run of part of the
  suite marked every other test as removed and then as new (each test is now compared with the last run that
  included it); results and history written by a newer version are no longer read as if they were the current
  format. Added: a browser test that opens a generated report from disk in Chromium, Firefox and WebKit, a CI job
  on the oldest supported Jest, and a benchmark script for big suites. Declared versions now match what is tested
  (see Compatibility in PLAN.md).
- **Phase 4: done.** "Copy for AI" and `failures.md`, the failure pre-analysis by rules (likely cause and suggested
  fix, no AI), the bad practice detector, the unified timeline of an attempt (steps, requests, console,
  screenshots), and the replay of failed tests inside the report for Cypress and Playwright (rrweb), with links to
  a step and to a moment of the replay.
- **Phase 5: done.** The pull request comment on GitHub (`lumyn comment`, also on the job summary) and the
  quarantine (`lumyn.quarantine.json`). Notifications and failure triage left this phase and have no date.
- **GitHub Actions only (Dec 2026).** The code and the READMEs support and test GitHub Actions alone; the examples
  for other providers moved to `docs/other-ci-providers.md`, marked as not tested.
- **Phase 6: WebdriverIO released (Dec 2026, 0.14.0).** `@lumyn/webdriverio` (WebdriverIO 10+, with Mocha, Jasmine or
  Cucumber) was picked by the user after the launch, without a request from users: steps from the commands of the
  test, the `lumyn.meta / step / attach` API, a screenshot per failure, the console and the requests, the replay,
  and the rules of the core (practices, categories, likely causes), with unit tests, a demo checked on Chrome, Edge
  and Firefox and a CI job. Its first version was published on npm by hand (trusted publishing needs the package to
  exist), and the release workflow publishes it from then on. It was then compared with the Cypress and Playwright
  adapters, feature by feature, by an independent audit, and the gaps were closed (tests stopped by a hook, step
  URLs, stubbed answers, file attachments, code frames in page objects, a video where the browser records one).
  Safari is checked too, on a macOS runner: safaridriver has no WebDriver BiDi, so there the console, the requests,
  the replay and the video come from a script the adapter adds to the page and reads after each command. Not
  covered: Appium and multiremote sessions. A video is recorded by Firefox itself, and on Chrome and Edge it is made
  of pictures of the page with ffmpeg, since their WebDriver BiDi has no screencast yet. The other adapters wait for
  what users ask for (see Future roadmap in PLAN.md).
- **Phase 7: done (Dec 2026).** The comparison table and seven images of the interface are in the READMEs. The
  browser tests of the report's controls and the last read of the READMEs followed.
- **Launch: done (Dec 2026), with 0.11.1.**
- **Phase 7.1: done (Dec 2026).** No use of Electron is left: the Cypress demo, its CI jobs and the benchmark name
  their browser (Chrome for the demo and the benchmark; Chrome, Edge, Firefox and WebKit on CI).
- **Off the roadmap (Dec 2026): Lumyn Server.** The project stays without infrastructure of its own: a static report
  plus history in an open-format file. A multi-project dashboard could be built on top of those files in the future,
  if there is real demand.

## Decisions

### npm names under the `lumyn` scope

Every published package lives in the npm org `lumyn` (Dec 2026 decision): npm refused the name `lumyn` (too similar
to `luxon`), and the user wanted all names under one scope. Folders keep their names (`packages/lumyn` for
`@lumyn/core`) and the CLI command is still `lumyn`. New adapters follow the same pattern (`@lumyn/webdriverio`).
The first `0.1.0` also went out under the old unscoped names (`cypress-lumyn-reporter` and the other three) before
the switch. The npm org `lumyn` protects the `@lumyn/*` names (created by the user). The repository folder (`lumyn-reporter`) and the
GitHub repository name don't change the npm package names.

### Order inside Phase 4

Order inside Phase 4 (Dec 2026), from the smallest and surest to the biggest and riskiest, so each step ships on
its own: the "Copy for AI" button and `failures.md` (item 4), the failure pre-analysis by rules (item 3, which then
also goes into `failures.md`), the bad practice detector (item 7), the unified timeline (item 2) and, last, the
Cypress replay (item 1) with links to a step and to a moment of the replay (item 19), followed by the same replay
for Playwright, which reuses the file format, the writer and the player. All of these are done, so Phase 4 is
complete.

### Phase 5 cut down to launch sooner

Phase 5 was cut down in Dec 2026 to launch sooner with only what can be validated now. It has two items, both
done:

1. The automatic PR comment on GitHub (item 16). It reuses the quality traffic light, the failure groups and the
   pre-analysis. Decided (Dec 2026): a CLI command (`lumyn comment`), a compact summary, one comment updated on each
   run, and the same text on the GitHub Actions job summary. Done.
2. Quarantine (item 8) through `lumyn.quarantine.json`. It changes the health score and the quality gates. Each
   entry can carry the kind of problem (product, test or environment) and the issue link. Done.

Notifications (item 17) and failure triage (item 18) left Phase 5 in Dec 2026, and Phase 6 (more adapters) left the
way to the launch the same month: the user wanted to launch sooner with only what could be validated. What each
one is, and why it waits, is under Future roadmap in PLAN.md.

### Phase 7: README images and comparison table

The user wants screenshots/GIFs of the interface in the README. They were left for the last phase (Phase 7), since
earlier images would go out of date. The comparison table was done together with the images: a very simple table
with Lumyn's main advantages over competitors, listing only what is already done, with each competitor feature
checked against official sources before publishing.

Phase 7 was left for last on purpose (Dec 2026 decision): the interface and the features were still changing, and
images or a comparison table made earlier would have gone out of date. Done in Dec 2026, after a review of the
interface that put the error first in a test, moved the filters behind a button and split the overview into three
tabs (Overview, Insights, Run). The comparison table lists only what is done, and each competitor feature was
checked against the official documentation. The images live in `docs/images` and `pnpm readme:images` retakes them
from the Cypress demo, except the pull request comment, which is a screenshot of a real comment on GitHub. The
current rules for the images and the table are in [development-notes.md](development-notes.md#readme-images-and-comparison-table).

### Phase 7.1: no Electron

Dec 2026 decision, done the same month, before the images of Phase 7: Electron left the project, because Cypress is
going to remove it, and the user wants no use or mention of Electron anywhere in the project (code, demos, CI,
tests, docs). Nothing uses it any more, and it is named only here and in the rule in CLAUDE.md. The READMEs list
Chrome, Edge, Firefox and WebKit, and CI runs the Cypress demo on those four. A plain `cypress run` picks Cypress's
default browser, so every Cypress command of the project names one: `pnpm demo:cypress` and `pnpm bench:overhead`
run on Chrome. The README images are taken from that Chrome run.

### Repository automation and releases

- **Done (before Phase 3):** Dependabot to update dependencies (`.github/dependabot.yml`). It was chosen over
  Renovate because it is simpler: built into GitHub, a single file, no app to install. It opens weekly PRs checked
  by CI, with groups (Playwright, lint, minor/patch, actions), `chore(deps): …` commits and immediate security
  fixes. No auto-merge: merging is one click. The Playwright Docker image tag in `ci.yml` is updated by hand,
  together with `@playwright/test` (CI fails if it falls behind). Security alerts (Dependabot alerts and security
  updates), "Private vulnerability reporting" on GitHub, and CodeQL (`.github/workflows/codeql.yml`). Issue/PR
  templates and a labeler per package.
- **Done (Dec 2026):** release-please (`.github/workflows/release.yml`). It uses the Conventional Commits to keep a
  release PR with the CHANGELOG; merging it creates the tag and the GitHub Release and publishes to npm with
  trusted publishing (no npm token) and provenance. The six packages share one version and one CHANGELOG at the
  root: the report UI and the schema live in their own folders but ship inside `@lumyn/core`, and release-please
  assigns commits to packages by folder, so separate versions would miss changes to the report. First version:
  `0.1.0`, published quietly (no announcement) to get real installs and feedback; the public announcement came with
  0.11.1 (Dec 2026).
- `0.1.0` was published by the user from their machine (trusted publishing can only be set up on a package that
  exists, so it has no provenance); from `0.2.0` on, CI publishes the packages with provenance and the trusted
  publishers are validated. `@lumyn/webdriverio` came later the same way: `0.14.0` by hand (Dec 2026), then from CI.

### GitHub Actions only

Decided in Dec 2026, to keep the project simple: Lumyn is built, tested and validated on GitHub Actions only.
`detectCi` reads branch, commit and build link from GitHub Actions only; any other CI is a generic
`{ provider: 'CI' }` from the `CI` variable, which is enough for the history warning and for the `git` storage to
push. `lumyn comment` only posts on GitHub. The untested examples for other providers live in
`docs/other-ci-providers.md`, and real support for them is a no-date wish under "Other CI providers" in PLAN.md.

### History: what the user wants and how it is stored

What the user wants from history: the comparison happens inside the report of the current run, with no need to
open older reports. Publishing the last N full reports in a branch was considered and left out (more options for
the user, heavier repository, more code); ask before bringing it back.

Decisions for the storage (PLAN.md, item 10): `local` (default) + `git` + recipes for custom storage. For `git`: a
`lumyn-history` branch in the project's own repo, one small file per run in a folder per code branch, only CI writes
(local runs read), a new code branch starts from the main branch's history, 100 runs per branch and 90 days without
a run before cleanup (both configurable), a failure never breaks the test run, and the CLI gets the same option. The
report embeds the 30 most recent runs of each test. Publishing the report on Pages is a docs recipe, not an option in
the code (no `branch: 'gh-pages'`).

The full design, as delivered:

- **Where the history is kept (item 10).** Long-term history without infrastructure of our own: JSON in an open
  format, and the team chooses where to keep it.
  - **`storage: 'local'` (default, no setup):** `.lumyn/history.json` in the project folder, with the last 20 runs.
    It works right away. On CI it can be kept with the CI cache, but caches expire (GitHub: 7 days without use), so
    it is a quick option, not a long-term one. If Lumyn runs in CI with no storage chosen, it warns that the
    history won't survive and points to the documentation. _Done, with a GitHub Actions cache example (examples for
    other providers, untested, are in `docs/other-ci-providers.md`)._
  - **`storage: 'git'` (recommended for teams and long-term history):** the history lives in a branch of the
    project's own repository (`lumyn-history` by default, name configurable). It is permanent and free, and it uses
    plain git, so any CI that can push should work, but only GitHub Actions is tested (this repository's CI saves
    its merged report's history this way). _Done._
    - **One small file per run**, in a folder per code branch (`<code branch>/<start time>-<run id>.json`), instead
      of one file per branch rewritten on every run. Measured in Dec 2026: 5,000 tests with 200 runs in a single
      file is 32 MB, and git would store a new copy of it on each run. With a file per run, two pipelines never
      edit the same file: a push that loses the race rebases and tries again.
    - **Only CI writes.** A run on a developer's machine reads the history of the branch to compare, and pushes
      nothing, so local experiments don't end up in the team's history.
    - **A new code branch starts from the main branch.** Its first run is compared with the history of the
      repository's main branch (configurable), and from then on with its own.
    - **Limits:** the last 100 runs of each code branch are kept, and the history of a code branch with no run for
      90 days is removed. Both are configurable. Cleaning up is deleting files.
    - **It never breaks the test run.** If git is missing, the push is refused (a pull request from a fork, a
      missing permission) or the network fails, Lumyn warns and the report is generated without the update.
    - **The CLI has the same option** (`--history-storage git`, next to `--history <file>`), for the step that
      merges the results of several machines.
  - **Custom storage (S3, Azure Blob, a file server…):** no integration in the code. The docs give a recipe:
    download the file before the tests and upload it afterwards (`history.path`). _Done: a recipe in the README._
  - **Rules for any storage.** A run of part of the suite (one file, one shard) doesn't confuse the history: each
    test is compared with the last run that included it, and with shards the history is kept by the step that
    merges the machines. History written by a newer version of Lumyn is left alone. _Done._
  - **Documentation required when the `git` storage is delivered:** the option in the "History" section of the
    `@lumyn/core` README and in each adapter's table, push permission on GitHub Actions, and the recipes for custom
    storage and for publishing the report. _Done, and checked on GitHub Actions by this repository's CI._
- **What the report shows from the history (item 11).** The comparison happens inside the report of the current
  run: people open one report and see how each test behaved in the last runs, without opening older reports and
  comparing by hand.
  - Per run, what changed since the last one: new failures, fixed, still failing, new and removed tests, and the
    tests that got slower. _Done._ Choosing which past run to compare with, not only the last one: a "Compared with"
    menu in the report, among the runs it embeds. _Done._
  - The pass rate trend of the last runs. Each run made in CI links to its build, where the full report of that
    day is kept as an artifact. That covers the rare need for screenshots, videos or steps of an old run. _Done._
  - Per test, a timeline of the last runs: result, duration and, for failures, the error, marked as a new error,
    the same error as the run before, or a different one. For this, the history keeps a short error message and an
    error key for failed and flaky tests. The key ignores numbers, ids and the failing line. _Done._
  - The report embeds the 30 most recent runs of each test, whatever the storage keeps. With 200 runs embedded,
    the HTML of a 5,000-test suite grows from 16 MB to 37 MB. _Done._
  - Publishing the latest report (GitHub Pages) is a recipe in the docs, not an option in the code.
    Reports carry screenshots, videos and traces, and committing them to a branch makes the repository grow fast.
    Pages can be deployed from a CI artifact, without a branch. _Done._
  - Not planned for now: publishing the last N full reports in a branch, each with its own link. It would cost a
    second option for the user, a heavier repository and more code to maintain. It can be added later without
    redoing anything, if real use shows that the timeline is not enough.

### WebdriverIO adapter

`@lumyn/webdriverio`, WebdriverIO 10+ with Mocha, picked by the user after the launch (Dec 2026, released with
0.14.0). A Selenium/Java/JUnit adapter was considered first and set aside: the user wants one ecosystem (Node) to
maintain. It covers what the Cypress and Playwright adapters cover (steps, metadata API, screenshots, console,
requests, replay, practices, categories, likely causes). Its first version, `0.14.0`, was published by the user by
hand (trusted publishing needs the package to exist); from the next one on it is in the pack list of `release.yml`
and CI publishes it with the others. It runs with Mocha, Jasmine and Cucumber (a scenario is a test). Safari runs
without WebDriver BiDi: the console, the requests, the replay and the video come from a script the service adds to
the page and reads after each command (`classic.ts`; the demo has `lumyn.expected.safari.json` for it, since
`browser.mock` does not exist there). Not covered: Appium, multiremote. The video comes from Firefox's own
screencast, and on Chrome and Edge from pictures of the page that ffmpeg (on the `PATH`) joins. How it is built and
its pitfalls are in [pitfalls/webdriverio.md](pitfalls/webdriverio.md).

### Decided against

Lumyn Server (the user wants simple infrastructure), an MCP server, and calling an AI provider from Lumyn. The list
of what was considered and left out, with the reasons, stays in PLAN.md › Considered and left out.

## Feature delivery notes

How each feature of PLAN.md was delivered. The numbers are the ones of PLAN.md.

- **1. Time-travel replay.** Done for Cypress (Dec 2026): the support file injects rrweb's recorder into the page,
  the plugin stores the recording of each failed attempt as a gzipped script file (`writeReplay` in the core), and
  the report plays it with rrweb's replayer (`replay-player.js`, copied next to the report only when there is a
  recording), in sync with the timeline. The `replay` option: `on-failure` (default), `always`, `false`. Done for
  Playwright too (Dec 2026; the user asked for it because the trace opens outside the report and needs a command
  line, which leaves non-technical readers out): the optional fixture adds the same recorder to the pages of the
  test, the events reach the reporter as an attachment, and the file format, the writer and the player are the
  ones of Cypress. Replay data is loaded through `<script>` files, because browsers block `fetch` of local files
  when the report is opened from disk (`file://`).
- **2. Unified timeline.** Done (Dec 2026). The steps, the requests, the console, the uncaught exceptions and the
  screenshots of an attempt are one timeline in the test detail, in the order they happened, with a filter per kind
  (`buildTimeline` in `packages/report/src/timeline.ts`, `AttemptTimeline.tsx`). Requests (`attempt.requests`:
  method, URL, status and times, never headers or bodies) come from the Command Log in Cypress and from the optional
  fixture in Playwright; they also feed the pre-analysis and `failures.md`. The video stays in its own section, with
  no date for syncing it to the timeline.
- **3. "Why did it fail?" from heuristics.** Done: the failure category, and the pre-analysis (Dec 2026): 18 rules
  about the error of the failed attempt (`analysis.ts` in the core, the first match gives the cause) and 5 that add
  context from the failure groups, the other browsers and the history. The result is stored per test
  (`test.analysis`, rule ids and what each rule saw); the texts live in `@lumyn/schema` (`hintText`, English, shared
  by `failures.md` and the report) and in the report's `i18n.tsx` (Portuguese). Documented in the `@lumyn/core`
  README, section "Likely cause and suggested fix". What was required on delivery:
  - **Documentation:** a section in the `@lumyn/core` README that says, in plain words:
    - there is no AI behind it, and **it costs the user nothing**: no API key, no account, no usage billed, no
      internet. This is a selling point, so it is stated up front and not buried in a note;
    - it runs on the user's machine when the report is generated, and nothing is sent anywhere;
    - how it reaches a conclusion: fixed rules over data Lumyn already collected (the error, the steps, the
      console, the network, the history and the failure groups);
    - the list of rules, each with the signal it looks at and the suggestion it gives;
    - the limit: it is a likely cause, not a diagnosis, because the rules don't read the logic of the user's code.
    - where to go from there: Lumyn has no AI, but it prepares the failures for the AI the user already has
      (item 4). The `failures.md` file next to the report and the "Copy for AI" button carry the errors in a short,
      clean form, so that assistant can give a deeper analysis. Say that this was a deliberate choice, so that
      Lumyn can stay free, with no costs.
  - **A notice in the report itself**, next to each suggestion ("Suggested by automatic rules, no AI"), with a link
    to that README section. Many readers of a report never open the README.
- **4. Hand the failure to the AI the user already has** (Dec 2026 decision). Done: "Copy for AI" on each failed or
  flaky test, "Copy all for AI" in the overview, and `failures.md` (the text is built in `@lumyn/schema`, so the
  file and the buttons always match), with the pre-analysis of item 3 in each failure.
- **7. Bad practice detector** (the first part of item 7). Done (Dec 2026): 3 rules over the steps of Cypress and
  Playwright tests (`fixed-wait`, `brittle-selector`, `near-timeout`), stored as `test.practices` by
  `checkPractices` in the core, with texts in `practiceText` (`@lumyn/schema`) and `i18n.tsx`, shown in each test
  and in the overview, and added to `failures.md`. Documented in the `@lumyn/core` README, section "Test practices
  to review". The rest of the item has no date.
- **8. Quarantine.** Done (Dec 2026). Decided with the user: a test is found by its spec file and full title (the
  report has a button that copies the entry); a test in quarantine counts for nothing in the health score and the
  traffic light, whatever its result; and `until` is an optional last day, after which the test counts again and
  the report says the quarantine expired. The test still runs and stays "failed" in the numbers ("3 failed (1 in
  quarantine)"), and Lumyn never skips a test or changes the framework's exit code. `quarantine.ts` in the core
  (`loadQuarantine`, `applyQuarantine`), the `quarantine` option in the 4 adapters and `--quarantine` /
  `--no-quarantine` in the CLI. Each entry can say what kind of problem it is (product, test or environment) and
  link its issue, which covers the main need of the triage (item 18).
- **10 and 11. History.** See [History: what the user wants and how it is stored](#history-what-the-user-wants-and-how-it-is-stored).
- **12. Executive View.** A "Ready for release" traffic light with its reasons, a 0 to 100 health score and the
  features with failures. The traffic light and the score lead the report, and the reasons are in the overview (Dec
  2026 refinement). The health score is the pass rate where each severity counts twice as much as the one below it
  (trivial 0.25 to blocker 4) and a flaky test counts half, rounded down. The formula is explained in the report
  and in the `@lumyn/core` README. Done.
- **13. Configurable quality gates.** Red: a blocker or critical test failed, a spec file could not run, or the
  score is below 80. Yellow: another test failed, the score is below 95, or no test ran. The limits and the blocking
  severities are set with the `gates` option (4 adapters) or CLI flags. The adapters don't change the exit code of
  the tests: `lumyn gate` reads the report and exits with 1 on red (`--fail-on yellow` too), the same on every
  framework. Done.
- **14. Export to PDF and CSV.** The Export button of the report gives a one or two page summary (the print window
  of the browser, "Save as PDF") and a CSV file with one row per test. Both are made in the page, with no PDF
  library and no server. Done (Dec 2026).
- **16. Automatic PR comment on GitHub.** Done (Dec 2026): `lumyn comment` (a CLI step after the report, like
  `lumyn gate`, not an adapter option) posts a compact summary built by `summarizeRun` and `summaryMarkdown`
  (`summary.ts` in the core): traffic light and reasons, counts, changes since the last run, up to ten failed tests
  with kind and likely cause, and folded groups, fixed and flaky tests. Each run updates the same comment, found by
  a hidden marker per key (default: the report title), and the same text goes to the GitHub Actions job summary.
  Posting never fails the build. This repository's CI comments on its own pull requests. Other providers (GitLab
  merge requests…) are under "Other CI providers" in the Future roadmap of PLAN.md.
- **17 and 18. Notifications and failure triage.** Moved out of Phase 5 in Dec 2026 (see
  [Phase 5 cut down to launch sooner](#phase-5-cut-down-to-launch-sooner)).

## Collection overhead measurements

Collection overhead under about 5% of run time. Measured in Dec 2026 with `pnpm bench:overhead` (the same suite with
and without Lumyn, median of 3 to 5 runs each way, report and history included): Cypress +0.5% on the demo and +0.8%
with 50 more tests (53 s runs), Playwright within the noise (between -3% and +0.6%), Jest +1% with 2,000 more tests.
Vitest adds about 0.13 s for 2,000 tests that do almost nothing (0.06 ms per test, half of it from Vitest's own
`includeTaskLocation`, which gives the line of each test): 51% of a 0.24 s run, around 1% of a real suite of that
size. Measured again after the requests were added (same month, 3 runs each way): Cypress +0.7%, Playwright within
the noise (-2.6%). The demos make one request, so a suite with heavy API traffic is still to be measured. Measured
again with the Cypress replay recording every test (same month, 3 runs each way): +0.9% on the demo and +1.1% with
50 more tests. The demo page is tiny, so an application with a large, busy page is still to be measured. Measured
again with the Playwright replay (same month): the recording alone adds 3.1% to the demo, which runs in three
browsers (5 runs each way), and reporter plus recording add 2.6% with 50 more tests per browser (3 runs each way,
21 s runs). The benchmark now turns the recording off on the "without" side, because the demo tests import the
fixture either way. Measured again with the Cypress demo on Chrome, the browser it runs on since Phase 7.1 (same
month, 3 runs each way): +1.2%. WebdriverIO, measured when its adapter was built (same month, on Chrome): +1.5% on
the demo (5 runs each way) and about 10 ms per test with 200 more tests (3 runs each way), which is 10% of a 19 s run
because those tests take 92 ms each on a local file. Almost all of it is the recording for the replay: with
`replay: false` the same run costs nothing that can be measured. A first version cost 70 ms per test, since
WebdriverIO sent the whole init script along with every event of the recorder (see
[pitfalls/webdriverio.md](pitfalls/webdriverio.md)).
