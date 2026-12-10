# Lumyn Reporter: product plan

> Brand: **Lumyn** ("it lights up why the test failed") · npm packages: `@lumyn/core` (core), `@lumyn/cypress`,
> `@lumyn/playwright`, `@lumyn/jest` and `@lumyn/vitest` (adapters)

## Positioning

Allure's strength is being framework-agnostic, and that is also its weakness: it treats Cypress as "just another
adapter". Allure 3 (TypeScript) already dropped Java and added a history file, so competing on "easy to install"
alone is not enough.

**Lumyn is the reporter that understands each framework from the inside and that anyone on the team can read.**

The architecture is the same as Allure's: **one shared core** (format, report, interface, CLI) and **one thin adapter
per framework**. Unlike Allure, the adapter generates the report at the end of the run (no extra step).

| Allure's weak spot                                   | Lumyn's answer                                                                                              |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| On failure: a stack trace, a screenshot, maybe video | **Failure replay** (DOM you can browse command by command, like Cypress Cloud's Test Replay, which is paid) |
| Flaky = "passed on retry"                            | **Flakiness engine**: score, trend, likely cause, quarantine                                                |
| The same error scattered across many tests           | **Failure groups** by error signature                                                                       |
| An interface for technical people                    | **Two modes**: Executive View and Debug View                                                                |
| Comparing runs takes work                            | **Run diff**: new failures, fixed, still failing, slower                                                    |
| Network/console missing or as loose attachments      | **Network, console and app errors** in sync on the timeline                                                 |
| Little help with "why is it flaky?"                  | **Bad practice detector** (`cy.wait(ms)`, brittle selectors, asserts close to the timeout)                  |

## Differentiating features

Each item ends with its status: done, the phase it belongs to (see [Roadmap](#roadmap)), or no date. "No date" means
wanted, but not on the way to the launch.

### Deep debugging

1. Time-travel replay (rrweb in the AUT; by default it is kept only for failures). Cypress first: Playwright already
   records a trace with DOM snapshots, and the report shows the command that opens it. Replay data is loaded through
   `<script>` files, because browsers block `fetch` of local files when the report is opened from disk (`file://`).
   _Done for Cypress (Dec 2026): the support file injects rrweb's recorder into the page, the plugin stores the
   recording of each failed attempt as a gzipped script file (`writeReplay` in the core), and the report plays it
   with rrweb's replayer (`replay-player.js`, copied next to the report only when there is a recording), in sync
   with the timeline. The `replay` option: `on-failure` (default), `always`, `false`. Done for Playwright too (Dec
   2026; the user asked for it because the trace opens outside the report and needs a command line, which leaves
   non-technical readers out): the optional fixture adds the same recorder to the pages of the test, the events
   reach the reporter as an attachment, and the file format, the writer and the player are the ones of Cypress._
2. Unified timeline: commands, network, console, exceptions, screenshots, video. _Done (Dec 2026). The steps, the
   requests, the console, the uncaught exceptions and the screenshots of an attempt are one timeline in the test
   detail, in the order they happened, with a filter per kind (`buildTimeline` in
   `packages/report/src/timeline.ts`, `AttemptTimeline.tsx`). Requests (`attempt.requests`: method, URL, status and
   times, never headers or bodies) come from the Command Log in Cypress and from the optional fixture in
   Playwright; they also feed the pre-analysis and `failures.md`. The video stays in its own section, with no date
   for syncing it to the timeline._
3. Automatic "Why did it fail?" from heuristics (no AI). Beyond the failure category that exists today, a
   pre-analysis of each failure with a **likely root cause** and a **suggested fix**, from rules over data Lumyn
   already collects. Examples: an element not found right after a navigation points to a missing wait; an element
   covered by another points to a modal or overlay; a 5xx request or a console error just before the failure points
   to the application; "started failing at commit X", "fails only on Firefox" and "same error in 5 tests" come from
   the history and the failure groups. It works offline, with no setup and no cost. Each rule has a fixed text, so
   the suggestion is general: the rules don't read the logic of the user's code.
   - **Documentation required on delivery:** a section in the `@lumyn/core` README that says, in plain words:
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

   _Done: the failure category, and the pre-analysis (Dec 2026): 18 rules about the error of the failed attempt
   (`analysis.ts` in the core, the first match gives the cause) and 5 that add context from the failure groups, the
   other browsers and the history. The result is stored per test (`test.analysis`, rule ids and what each rule saw);
   the texts live in `@lumyn/schema` (`hintText`, English, shared by `failures.md` and the report) and in the report's
   `i18n.tsx` (Portuguese). Documented in the `@lumyn/core` README, section "Likely cause and suggested fix"._

4. Hand the failure to the AI the user already has, with no integration to maintain (Dec 2026 decision). The same
   text is offered in two ways:
   - a **"Copy for AI" button** on each failed test, with the error, steps, code frame, console and the test's
     history, ready to paste into any assistant;
   - a **`failures.md` file** written next to the report with every failure of the run in that format. Coding
     assistants already read project files, so "read `lumyn-report/failures.md` and fix it" works with any of them,
     and the assistant can see the application code to propose a real fix.

   Not planned: calling an AI provider with the user's key, and an MCP server. Both add dependencies, upkeep and
   privacy concerns that the file and the button avoid.

   _Done: "Copy for AI" on each failed or flaky test, "Copy all for AI" in the overview, and `failures.md` (the text is
   built in `@lumyn/schema`, so the file and the buttons always match), with the pre-analysis of item 3 in each failure._

5. Readable assertion diff. _Done: expected and received values are colored like in a terminal (Jest, Vitest,
   Playwright). No date: a structural diff for objects and JSON._

### Flaky tests

6. Per-test flaky score based on history. _Done._
7. Likely cause of a flaky test (timing, order, shared data, network, environment). _No date._ The bad practice
   detector (`cy.wait(ms)`, brittle selectors, asserts close to the timeout) is the part that comes first. _Done: the
   detector (Dec 2026): 3 rules over the steps of Cypress and Playwright tests (`fixed-wait`, `brittle-selector`,
   `near-timeout`), stored as `test.practices` by `checkPractices` in the core, with texts in `practiceText`
   (`@lumyn/schema`) and `i18n.tsx`, shown in each test and in the overview, and added to `failures.md`. Documented
   in the `@lumyn/core` README, section "Test practices to review". The rest of the item has no date._
8. Quarantine through `lumyn.quarantine.json`. Each entry can say what kind of problem it is (product, test or
   environment) and link its issue, which covers the main need of the triage (item 18). _Done (Dec 2026). Decided
   with the user: a test is found by its spec file and full title (the report has a button that copies the entry);
   a test in quarantine counts for nothing in the health score and the traffic light, whatever its result; and
   `until` is an optional last day, after which the test counts again and the report says the quarantine expired.
   The test still runs and stays "failed" in the numbers ("3 failed (1 in quarantine)"), and Lumyn never skips a
   test or changes the framework's exit code. `quarantine.ts` in the core (`loadQuarantine`, `applyQuarantine`),
   the `quarantine` option in the 4 adapters and `--quarantine` / `--no-quarantine` in the CLI._
9. "Top 10 most expensive" ranking (wasted CI time). _No date._

### Painless history

10. **Where the history is kept.** Long-term history without infrastructure of our own: JSON in an open format, and
    the team chooses where to keep it.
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
11. **What the report shows from the history.** The comparison happens inside the report of the current run: people
    open one report and see how each test behaved in the last runs, without opening older reports and comparing by
    hand.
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

### Non-technical readers

12. Executive View: a "Ready for release" traffic light with its reasons, a 0 to 100 health score and the features
    with failures, at the top of the overview. The health score is the pass rate where each severity counts twice as
    much as the one below it (trivial 0.25 to blocker 4) and a flaky test counts half, rounded down. The formula is
    explained in the `@lumyn/core` README and linked from the report. _Done._
13. Configurable quality gates. Red: a blocker or critical test failed, a spec file could not run, or the score is
    below 80. Yellow: another test failed, the score is below 95, or no test ran. The limits and the blocking
    severities are set with the `gates` option (4 adapters) or CLI flags. The adapters don't change the exit code of
    the tests: `lumyn gate` reads the report and exits with 1 on red (`--fail-on yellow` too), the same on every
    framework. _Done._
14. Export to PDF / summary. _No date._
15. Interface in pt-BR and en, light and dark theme. _Done._

### Collaboration

16. Automatic PR comment on GitHub. _Done (Dec 2026): `lumyn comment` (a CLI step after the
    report, like `lumyn gate`, not an adapter option) posts a compact summary built by `summarizeRun` and
    `summaryMarkdown` (`summary.ts` in the core): traffic light and reasons, counts, changes since the last run, up to
    ten failed tests with kind and likely cause, and folded groups, fixed and flaky tests. Each run updates the same
    comment, found by a hidden marker per key (default: the report title), and the same text goes to the GitHub
    Actions job summary. Posting never fails the build. This repository's CI comments on its own pull requests.
    Other providers (GitLab merge requests…) are under "Other CI providers" below the roadmap._
17. Slack / Teams / Discord notifications. _No date (moved out of Phase 5 in Dec 2026, see the roadmap). The pull
    request comment already makes GitHub notify whoever follows the pull request._
18. Failure triage (product / test / environment) plus a link to Jira/GitHub. There is no server, so the decisions
    are kept in a file in the repository, like the quarantine. _No date (moved out of Phase 5 in Dec 2026, see the
    roadmap). The quarantine entries carry the kind of problem and the issue link in the meantime._
19. Deep links. _Done: a link to a test, to an attempt, to a step of its timeline and to a moment of its replay
    (`#/test/<id>?attempt=2&step=14`, `#/test/<id>?attempt=2&t=3500`)._

### Experience

20. The report is a single self-contained HTML file with the interface and the data. It opens with a double click
    (`file://`). Screenshots, videos and traces sit in an `attachments` folder next to it. _Done._
21. Search and keyboard shortcuts (`/`, `j`/`k`, `f`). _Done._
22. `npx lumyn init` sets everything up. _No date._
23. Integrations: cypress-axe, cucumber/Gherkin, visual testing. _No date._

## Architecture

```text
packages/
  lumyn/       @lumyn/core                Published core: API (ResultsWriter, writeReport…), types, HTML interface, `lumyn` CLI
  cypress/     @lumyn/cypress     Cypress 16+ adapter: plugin (Node) + support (browser)
  playwright/  @lumyn/playwright  Playwright adapter: Reporter API
  jest/        @lumyn/jest        Jest adapter: reporter + optional runtime API
  vitest/      @lumyn/vitest      Vitest adapter: reporter + optional runtime API
  schema/      @lumyn/schema (private)    Types for the results format, bundled into `@lumyn/core`
  report/      @lumyn/report (private)    React + Vite UI built into a single index.html, bundled into `@lumyn/core`
examples/
  shop-app/          Shared demo app
  cypress-demo/      Cypress demo
  playwright-demo/   Playwright demo (Chromium, Firefox, WebKit)
  unit-shop/         Shared code for the unit test demos
  jest-demo/         Jest demo
  vitest-demo/       Vitest demo
```

- **A single on-disk format** (`spec-*.json`, `run-*.json`, `attachments/`) for every adapter, written by the core's
  `ResultsWriter`. Parallel runs and runs from different frameworks can be merged.
- **Cypress, browser side** (support file): Command Log (`log:added`/`log:changed`), `test:before:run`/
  `test:after:run`, the AUT's `console.error`/`warn`, `uncaught:exception`. It sends data to Node through the
  plugin's local HTTP server (the `cy.task` channel is closed in Cypress 16).
- **Cypress, Node side** (plugin): matches screenshots (`after:screenshot`), writes one JSON per spec in `after:spec`
  and generates the report in `after:run`.
- **Playwright** (reporter): `onTestEnd` per attempt (steps with hooks and `test.step`, error with code frame,
  screenshots, video, trace); `onEnd` groups by file and project and generates the report.
- **New frameworks** (WebdriverIO…): only a thin adapter on top of the `@lumyn/core` API.
- **Jest / Vitest** (unit tests): each framework's native reporter (`reporters: [...]`). There is no browser, so no
  screenshots or videos; the interface already hides empty sections. Optional steps through a `lumyn.step('…')` API.

## Roadmap

| Phase                             | Delivery                                                                                                                                                                                                         | Goal                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| **0. Foundation**                 | `@lumyn/core`, Cypress and Playwright adapters, a single HTML file with tests, status, error, steps, screenshots, videos, traces                                                                                 | End to end working                             |
| **1. Solid base + Allure parity** | CI with a browser matrix, automated tests, Cypress on WebKit, attachments, tags, filters, charts, merging parallel runs                                                                                          | Nothing basic missing, no regressions          |
| **2. Unit tests**                 | `@lumyn/jest` and `@lumyn/vitest` adapters, optional `lumyn.step()` API                                                                                                                                          | Cover unit/integration tests too, in JS and TS |
| **3. Differentiators**            | History (local and `git` storage, per-test timeline with past errors, compare with any past run), flaky score, failure groups, Executive View with quality gates                                                 | What the launch needs                          |
| **4. Deep debugging**             | Failure replay for Cypress and Playwright (rrweb), timeline with network/console, bad practice detector, failure pre-analysis (likely cause and suggested fix, by rules), "Copy for AI" button and `failures.md` | Find the cause without running the test again  |
| **5. Team**                       | PR comment, quarantine                                                                                                                                                                                           | Daily use on CI                                |
| **6. Platform**                   | More adapters (WebdriverIO…). No date: moved out in Dec 2026, see below                                                                                                                                          | Scale, after the launch                        |
| **7. README showcase**            | Screenshots/GIFs of the interface and the competitor comparison table in the README                                                                                                                              | Show what Lumyn does, with the final interface |
| **7.1. No Electron**              | Remove Electron from the code, the demos, CI and the docs (Cypress is dropping it)                                                                                                                               | Nothing tied to a browser on its way out       |

Where it stands (Dec 2026): Phases 0 to 5 are done and published (0.10.0, quietly, with no announcement yet).
Phase 6 has no date. Phases 7 and 7.1 are done: the READMEs have the images of the interface and the comparison
table, and nothing uses Electron.

Only the announcement is left. The two steps before it are done (Dec 2026): browser tests of the report's controls
(filters, tabs, search, shortcuts, theme, a merged report, a narrow screen), and a last read of the READMEs as someone
who arrives from the announcement, which added a quick start and fixed the CI examples.

The launch was first recommended for the end of Phase 3, with the replay as the first big release after it. The
user chose to finish Phases 4 and 5 first, so the announcement shows the replay, the PR comment and the quarantine.
Releases are automated (release-please, see Repository automation), the collection overhead is measured (see Risks)
and the `git` history storage is checked on GitHub Actions by this repository's own CI.

Order inside Phase 4 (Dec 2026), from the smallest and surest to the biggest and riskiest, so each step ships on
its own: the "Copy for AI" button and `failures.md` (item 4), the failure pre-analysis by rules (item 3, which then
also goes into `failures.md`), the bad practice detector (item 7), the unified timeline (item 2) and, last, the
Cypress replay (item 1) with links to a step and to a moment of the replay (item 19), followed by the same replay
for Playwright, which reuses the file format, the writer and the player. All of these are done, so Phase 4 is
complete.

Phase 5 was cut down in Dec 2026 to launch sooner with only what can be validated now. It has two items, both
done:

1. The automatic PR comment on GitHub (item 16). It reuses the quality traffic light, the failure groups and the
   pre-analysis. Decided (Dec 2026): a CLI command (`lumyn comment`), a compact summary, one comment updated on each
   run, and the same text on the GitHub Actions job summary. Done.
2. Quarantine (item 8) through `lumyn.quarantine.json`. It changes the health score and the quality gates. Each
   entry can carry the kind of problem (product, test or environment) and the issue link. Done.

Notifications (item 17) left Phase 5 in Dec 2026 and have no date: each service (Slack, Teams, Discord) has its own
message format and needs a real workspace to be tested, and the user wants to launch sooner with only what is
validated. When they come back, they send the summary of `summarizeRun` (already used by the PR comment) to a
webhook.

Failure triage (item 18) left Phase 5 too and has no date. The report is a static file and cannot write decisions
to the repository, so people would copy JSON from the report into a file and commit it, and each decision has to be
matched with the same failure in later runs. That is a lot of interface and file format design for a flow that may
not feel good without a server. The kind of problem and the issue link on the quarantine entries cover the main
need until real use shows whether the full triage is worth it.

Phase 6 (more adapters) left the way to the launch in Dec 2026 and has no date. Cypress, Playwright, Jest and
Vitest cover most of the people the announcement will reach, each new adapter needs its own demo, CI job and real
tests on the framework, and after the launch the users themselves will say which one is missing. Candidates, in no
order: WebdriverIO (which also covers mobile through Appium), Mocha, Cucumber.js, the Node test runner, TestCafe,
Nightwatch, Jasmine/Karma and Detox. Each one is a thin adapter on top of the `@lumyn/core` API.

Phase 7 was left for last on purpose (Dec 2026 decision): the interface and the features were still changing, and
images or a comparison table made earlier would have gone out of date. Done in Dec 2026, after a review of the
interface that put the error first in a test, moved the filters behind a button and split the overview into three
tabs (Overview, Insights, Run). The comparison table lists only what is done, and each competitor feature was
checked against the official documentation. The images live in `docs/images` and `pnpm readme:images` retakes them
from the Cypress demo, except the pull request comment, which is a screenshot of a real comment on GitHub.

Phase 7.1 (Dec 2026 decision, done the same month, before the images of Phase 7): Electron left the project,
because Cypress is going to remove it. Nothing uses it any more, and it is named only here and in the decision
recorded in CLAUDE.md. The READMEs list Chrome, Edge, Firefox and WebKit, and CI runs the Cypress demo on those four.
A plain `cypress run` picks Cypress's default browser, so every Cypress command of the project names one:
`pnpm demo:cypress` and `pnpm bench:overhead` run on Chrome. The README images are taken from that Chrome run.

No date yet (wanted, not scheduled): the structural diff for objects (item 5), the likely cause of flaky tests (7),
the ranking of the most expensive tests (9), export to PDF (14), the notifications (17), the failure triage (18),
`npx lumyn init` (22), the integrations (23), more adapters (Phase 6) and other CI providers (below). They get a
phase after the launch, when real use shows which ones matter.

### Other CI providers

Decided in Dec 2026: Lumyn is built, tested and validated on **GitHub Actions only**, to keep the project simple.
The code reads the branch, the commit and the build link only from GitHub Actions (any other CI is just "a CI",
from the `CI` variable), and `lumyn comment` only posts on GitHub pull requests. Examples for other providers stay
in `docs/other-ci-providers.md`, marked as not tested.

Wanted in the future, with no date: real support for GitLab CI (including the merge request comment), Jenkins,
Bitbucket Pipelines, CircleCI, Azure DevOps, Buildkite and TeamCity. Each one means reading its environment
variables again, its comment API where it has one, and a way to test it for real before calling it supported.

### Repository automation (GitHub bots)

- **Done (before Phase 3):** Dependabot to update dependencies. It was chosen over Renovate because it is simpler:
  built into GitHub, a single file, no app to install. It opens weekly PRs checked by CI, with groups (Playwright,
  lint, minor/patch, actions) and immediate security fixes. No auto-merge: merging is one click. The Playwright
  Docker image tag in `ci.yml` is updated by hand (CI fails if it falls behind). Security alerts (Dependabot alerts)
  and CodeQL. Issue/PR templates and a labeler per package.
- **Done (Dec 2026):** release-please (`.github/workflows/release.yml`). It uses the Conventional Commits to keep a
  release PR with the CHANGELOG; merging it creates the tag and the GitHub Release and publishes to npm with
  trusted publishing (no npm token) and provenance. The five packages share one version and one CHANGELOG at the root: the report UI and the schema live
  in their own folders but ship inside `@lumyn/core`, and release-please assigns commits to packages by folder, so
  separate versions would miss changes to the report. First version: `0.1.0`, published quietly to get real
  installs and feedback; the public announcement comes later.

### Progress

- **Phase 0: done.**
- **Phase 1: done.** Automated tests (Vitest), CI with a browser matrix plus report verification and a merged
  report, Cypress on WebKit, `composeOn` (several listeners per event in Cypress), metadata (severity, owner,
  description, issue/TMS links), custom attachments, browser console in Playwright (fixture), failure categories
  ("Why did it fail"), filters (tag, severity, browser, reason), charts (reasons, slowest, by tag, duration per
  spec), merging several folders and frameworks, quality gates (ESLint, Prettier, markdownlint, TypeScript in tests
  and demos, Husky, lint-staged, Conventional Commits) and demos that mix JavaScript and TypeScript.
  Green CI on GitHub, parameters for data-driven tests, epic › feature › story (like Allure's "Behaviors") with
  results and a filter by feature, custom steps in Cypress (`cy.lumynStep`, also grouped in the Command Log), custom
  environment info, CI detection and a CI usage guide (other providers were dropped in Dec 2026, see Other CI
  providers).
- **Phase 2: done.** `@lumyn/jest` (Jest 29+) and `@lumyn/vitest` (Vitest 5+) adapters with
  attempts/retries and flaky detection, errors with a code snippet built from the source file, colored diff, console
  (Vitest), an optional `lumyn.meta / step / attach` API shared by both, JS and TS demos, tests and CI jobs. The core
  gained `codeFrameFromSource`, `createRuntimeApi` and keeping specs from different frameworks apart when merging.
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
- **Phase 4: done.** "Copy for AI" and `failures.md`, the failure pre-analysis by rules (likely cause and suggested
  fix, no AI), the bad practice detector, the unified timeline of an attempt (steps, requests, console,
  screenshots), and the replay of failed tests inside the report for Cypress and Playwright (rrweb), with links to
  a step and to a moment of the replay.
- **Phase 5: done.** The pull request comment on GitHub (`lumyn comment`, also on the job summary) and the
  quarantine (`lumyn.quarantine.json`). Notifications and failure triage left this phase and have no date.
- **GitHub Actions only (Dec 2026).** The code and the READMEs support and test GitHub Actions alone; the examples
  for other providers moved to `docs/other-ci-providers.md`, marked as not tested.
- **Phase 6: no date.** More adapters wait for the launch and for what users ask for.
- **Phase 7: done (Dec 2026).** The comparison table and seven images of the interface are in the READMEs. The
  browser tests of the report's controls and the last read of the READMEs followed. Only the announcement is left.
- **Phase 7.1: done (Dec 2026).** No use of Electron is left: the Cypress demo, its CI jobs and the benchmark name
  their browser (Chrome for the demo and the benchmark; Chrome, Edge, Firefox and WebKit on CI).
- **Review in the middle of Phase 3 (Dec 2026).** Fixed: merging Cypress runs from several browsers kept only the
  most recent result of each test (now each browser keeps its results and becomes a filter); a run of part of the
  suite marked every other test as removed and then as new (each test is now compared with the last run that
  included it); results and history written by a newer version are no longer read as if they were the current
  format. Added: a browser test that opens a generated report from disk in Chromium, Firefox and WebKit, a CI job
  on the oldest supported Jest, and a benchmark script for big suites. Declared versions now match what is tested
  (see Compatibility).
- **Off the roadmap (Dec 2026): Lumyn Server.** The project stays without infrastructure of its own: a static report
  plus history in an open-format file. A multi-project dashboard could be built on top of those files in the future,
  if there is real demand.

## Compatibility

- **Browsers (CI test matrix):** Chrome, Edge, Firefox and **WebKit** (Safari's engine, through Cypress'
  `experimentalWebKitSupport` plus `playwright-webkit`).
- **Frameworks:** Cypress 16+ (earlier versions are not supported), Playwright 1.42+, Jest 29+, Vitest 5+. CI runs
  the latest version of each one, and Jest also on 29. Playwright 1.42 is the first version with the `tag` and `annotation` test details that the
  adapter reads; versions between 1.42 and the latest are not run in CI (older Playwright releases don't start on
  current Node versions, so a job for the oldest one isn't practical).
- **JavaScript and TypeScript:** the adapters are published compiled (JS) with types (`.d.ts`). The framework itself
  transpiles `.ts` tests, so the report is the same either way.
- **Node:** 22+ (what Cypress 16 and Vitest 5 require, and what CI runs).

## Risks

- Report size with replay and video: record always, keep only failures, and compress. Done for the replay: a
  recording of the demo shop is about 3 KB gzipped (21 KB of JSON), and the player (282 KB) is copied only into
  reports that have a recording. A recording stops at 50,000 events or 25 MB before compression.
- Big suites. Measured in Dec 2026 with `pnpm bench:report` (12 steps per test, 20 runs of history): 5,000 tests
  give a 16 MB HTML that opens in 0.4 s; 20,000 tests give 64 MB and open in 1.2 to 1.7 s (Chromium and WebKit).
  The interface holds up; the size is what to watch in suites with many recordings.
- Collection overhead under about 5% of run time. Measured in Dec 2026 with `pnpm bench:overhead` (the same suite
  with and without Lumyn, median of 3 to 5 runs each way, report and history included): Cypress +0.5% on the demo
  and +0.8% with 50 more tests (53 s runs), Playwright within the noise (between -3% and +0.6%), Jest +1% with 2,000
  more tests. Vitest adds about 0.13 s for 2,000 tests that do almost nothing (0.06 ms per test, half of it from
  Vitest's own `includeTaskLocation`, which gives the line of each test): 51% of a 0.24 s run, around 1% of a real
  suite of that size. Measured again after the requests were added (same month, 3 runs each way): Cypress +0.7%,
  Playwright within the noise (-2.6%). The demos make one request, so a suite with heavy API traffic is still to be
  measured. Measured again with the Cypress replay recording every test (same month, 3 runs each way): +0.9% on the
  demo and +1.1% with 50 more tests. The demo page is tiny, so an application with a large, busy page is still to
  be measured. Measured again with the Playwright replay (same month): the recording alone adds 3.1% to the demo,
  which runs in three browsers (5 runs each way), and reporter plus recording add 2.6% with 50 more tests per
  browser (3 runs each way, 21 s runs). The benchmark now turns the recording off on the "without" side, because
  the demo tests import the fixture either way. Measured again with the Cypress demo on Chrome, the browser it runs
  on since Phase 7.1 (same month, 3 runs each way): +1.2%.
- `git` storage depends on the CI being allowed to push (token permissions, protected branches). A refused push only
  warns. On GitHub Actions it is checked by this repository's CI, which saves the history of its merged report.
- Replay fidelity: rrweb rebuilds the DOM, so canvas, iframes from another origin and some styles may not look the
  same as in the real page. Check it on real applications before promising it.
- WebKit in Cypress is still experimental, and its behavior can change between versions. Today errors come without
  a code frame and without a source-mapped stack; the rest of the report works.
