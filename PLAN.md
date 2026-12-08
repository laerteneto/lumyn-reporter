# Lumyn Reporter: product plan

> Brand: **Lumyn** ("it lights up why the test failed") · npm packages: `lumyn` (core), `cypress-lumyn-reporter`,
> `playwright-lumyn-reporter`, `jest-lumyn-reporter` and `vitest-lumyn-reporter` (adapters)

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

### Deep debugging

1. Time-travel replay (rrweb in the AUT; by default it is kept only for failures). Cypress first: Playwright already
   records a trace with DOM snapshots, and the report shows the command that opens it. Replay data is loaded through
   `<script>` files, because browsers block `fetch` of local files when the report is opened from disk (`file://`).
2. Unified timeline: commands, network, console, exceptions, screenshots, video
3. Automatic "Why did it fail?" from heuristics (no AI). Beyond the failure category that exists today, a
   pre-analysis of each failure with a **likely root cause** and a **suggested fix**, from rules over data Lumyn
   already collects. Examples: an element not found right after a navigation points to a missing wait; an element
   covered by another points to a modal or overlay; a 5xx request or a console error just before the failure points
   to the application; "started failing at commit X", "fails only on Firefox" and "same error in 5 tests" come from
   the history and the failure groups. It works offline, with no setup and no cost. Each rule has a fixed text, so
   the suggestion is general: the rules don't read the logic of the user's code.
   - **Documentation required on delivery:** a section in the `lumyn` README that says, in plain words:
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
4. Hand the failure to the AI the user already has, with no integration to maintain (Dec 2026 decision). The same
   text is offered in two ways:
   - a **"Copy for AI" button** on each failed test, with the error, steps, code frame, console and the test's
     history, ready to paste into any assistant;
   - a **`failures.md` file** written next to the report with every failure of the run in that format. Coding
     assistants already read project files, so "read `lumyn-report/failures.md` and fix it" works with any of them,
     and the assistant can see the application code to propose a real fix.

   Not planned: calling an AI provider with the user's key, and an MCP server. Both add dependencies, upkeep and
   privacy concerns that the file and the button avoid.

5. Readable assertion diff (structural for objects/JSON)

### Flaky tests

6. Per-test flaky score based on history
7. Likely cause classification (timing, order, shared data, network, environment), including a bad practice detector
   (`cy.wait(ms)`, brittle selectors, asserts close to the timeout)
8. Quarantine through `lumyn.quarantine.json`
9. "Top 10 most expensive" ranking (wasted CI time)

### Painless history

10. Long-term history **without infrastructure of our own**: JSON in an open format, and the team chooses where to
    keep it. The goal: **the comparison happens inside the report of the current run**. People open one report and
    see how each test behaved in the last runs, without opening older reports and comparing by hand. **Decision
    (Dec 2026)**, replacing "local + cache only":
    - **What the report shows from the history:**
      - Per test, a timeline of the last runs: result, duration and, for failures, the error message, marked as a
        new error or the same error as the run before. For this, the history keeps a short error message and the
        failure signature of each failed test (text only, and only for failures).
      - Per run, what changed: new failures, fixed, still failing, new and removed tests. The reader can choose
        which past run to compare with, not only the last one.
      - Each run in the trend links to its CI build, where the full report of that day is kept as an artifact.
        That covers the rare need for screenshots, videos or steps of an old run.
    - **Not built now: publishing the last N full reports** in a branch, each with its own link. It would cost a
      second option for the user, a heavier repository and more code to maintain. It can be added later without
      redoing anything, if real use shows that the timeline above is not enough.
    - **`storage: 'local'` (default, no setup):** `.lumyn/history.json` in the project folder, works right away. On
      CI it can be kept with the CI cache, but caches expire (GitHub: 7 days without use), so it is a quick option,
      not a long-term one.
    - **`storage: 'git'` (recommended for teams and long-term history):** history lives in a branch of the project's
      own repository (`lumyn-history` by default, name configurable). It is permanent, free, and works with any git
      host (GitHub, GitLab, Bitbucket, Azure Repos…) and any CI (GitHub Actions, Jenkins, GitLab CI, Bitbucket
      Pipelines…), as long as the CI can push. A failed write never breaks the test run (it only warns).
      - **One small file per run**, in a folder per code branch (`<code branch>/<start time>-<run id>.json`), instead
        of one file per branch that is rewritten on every run. Measured in Dec 2026: 5,000 tests with 200 runs in a
        single file is 32 MB, and git would store a new copy of it on each run. With a file per run, two pipelines
        never edit the same file (a push that loses the race just rebases and retries), and cleanup is deleting
        files: runs beyond the limit (100 to 200 per branch) and branches with no run in N days (configurable).
      - **The report embeds only the most recent runs of each test** (about 30), whatever the storage keeps. With
        200 runs embedded, the HTML of that same suite grows from 16 MB to 37 MB.
      - **Publishing the latest report (GitHub Pages, GitLab Pages) is a recipe in the docs, not a storage option.**
        Reports carry screenshots, videos and traces, and committing them to a branch makes the repository grow
        fast. Pages can be deployed from a CI artifact, without a branch. This replaces the earlier idea of
        `branch: 'gh-pages'`.
    - **Custom storage (S3, Azure Blob, a file server…):** no integration in the code. The docs give a recipe:
      download the file before the tests and upload it afterwards (`history.path`).
    - **Documentation:** push permission on CI with an example per provider (GitHub, GitLab, Bitbucket, Jenkins),
      the recipe to publish the report on Pages, and recipes for custom storage.
    - **Runs of part of the suite** (one file, one shard) don't confuse the history: each test is compared with
      the last run that included it. With shards, history is kept by the step that merges the machines.
    - **CI warning:** if Lumyn detects a CI with no storage configured, it warns that history won't survive between
      runs and points to the documentation.
    - **Documentation required on delivery:** a "History" section in the `lumyn` README (default, `history.storage`,
      cache examples for GitHub Actions, GitLab, CircleCI, Azure DevOps and Jenkins, cache limitations) and the
      option in each adapter's table.
11. Trends: pass rate, duration regressions, new and removed tests, and the per-test timeline described above

### Non-technical readers

12. Executive View: a "Ready for release" traffic light, a 0 to 100 health score, failures by business feature
13. Configurable quality gates (they also set the CI exit code). Delivered together with the Executive View: the
    traffic light is the result of these rules
14. Export to PDF / summary
15. Interface in pt-BR and en, light and dark theme

### Collaboration

16. Automatic PR comment (GitHub/GitLab)
17. Slack / Teams / Discord notifications
18. Failure triage (product / test / environment) plus a link to Jira/GitHub. There is no server, so the decisions
    are kept in a file in the repository, like the quarantine
19. Deep links to a test, a step and a moment in the replay

### Experience

20. A single self-contained HTML file (opens with a double click, `file://`)
21. Search and keyboard shortcuts (`/`, `j`/`k`, `f`)
22. `npx lumyn init` sets everything up
23. Integrations: cypress-axe, cucumber/Gherkin, visual testing

## Architecture

```text
packages/
  lumyn/       lumyn                      Published core: API (ResultsWriter, writeReport…), types, HTML interface, `lumyn` CLI
  cypress/     cypress-lumyn-reporter     Cypress 16+ adapter: plugin (Node) + support (browser)
  playwright/  playwright-lumyn-reporter  Playwright adapter: Reporter API
  jest/        jest-lumyn-reporter        Jest adapter: reporter + optional runtime API
  vitest/      vitest-lumyn-reporter      Vitest adapter: reporter + optional runtime API
  schema/      @lumyn/schema (private)    Types for the results format, bundled into `lumyn`
  report/      @lumyn/report (private)    React + Vite UI built into a single index.html, bundled into `lumyn`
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
- **New frameworks** (WebdriverIO…): only a thin adapter on top of the `lumyn` API.
- **Jest / Vitest** (unit tests): each framework's native reporter (`reporters: [...]`). There is no browser, so no
  screenshots or videos; the interface already hides empty sections. Optional steps through a `lumyn.step('…')` API.

## Roadmap

| Phase                             | Delivery                                                                                                                                                                                                                              | Goal                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| **0. Foundation**                 | `lumyn` core, Cypress and Playwright adapters, a single HTML file with tests, status, error, steps, screenshots, videos, traces                                                                                                       | End to end working                             |
| **1. Solid base + Allure parity** | CI with a browser matrix, automated tests, Cypress on WebKit, attachments, tags, filters, charts, merging parallel runs                                                                                                               | Nothing basic missing, no regressions          |
| **2. Unit tests**                 | `jest-lumyn-reporter` and `vitest-lumyn-reporter` adapters, optional `lumyn.step()` API                                                                                                                                               | Cover unit/integration tests too, in JS and TS |
| **3. Differentiators**            | History (local and `git` storage, per-test timeline with past errors, compare with any past run), flaky score, failure groups, Executive View with quality gates, README with interface images/GIFs and a competitor comparison table | What the launch needs                          |
| **4. Deep debugging**             | Failure replay for Cypress (rrweb), timeline with network/console, bad practice detector, failure pre-analysis (likely cause and suggested fix, by rules), "Copy for AI" button and `failures.md`                                     | The "wow" after the launch                     |
| **5. Team**                       | PR comment, notifications, triage, quarantine                                                                                                                                                                                         | Daily use on CI                                |
| **6. Platform**                   | More adapters (WebdriverIO…)                                                                                                                                                                                                          | Scale                                          |

Recommended public launch: at the end of Phase 3. Replay moved to Phase 4 (Dec 2026 review): it is the biggest and
riskiest item, and launching without it brings feedback from real users sooner. It becomes the first big release
after the launch.

### Repository automation (GitHub bots)

- **Done (before Phase 3):** Dependabot to update dependencies. It was chosen over Renovate because it is simpler:
  built into GitHub, a single file, no app to install. It opens weekly PRs checked by CI, with groups (Playwright,
  lint, minor/patch, actions) and immediate security fixes. No auto-merge: merging is one click. The Playwright
  Docker image tag in `ci.yml` is updated by hand (CI fails if it falls behind). Security alerts (Dependabot alerts)
  and CodeQL. Issue/PR templates and a labeler per package.
- **At launch (end of Phase 3):** release-please. It uses the Conventional Commits to keep a release PR with the
  CHANGELOG and per-package versions; once approved, it creates the tag and the GitHub Release and publishes to npm.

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
  environment info, detection of 8 CI providers and a usage guide per provider (including Jenkins' CSP restriction).
- **Phase 2: done.** `jest-lumyn-reporter` (Jest 29+) and `vitest-lumyn-reporter` (Vitest 5+) adapters with
  attempts/retries and flaky detection, errors with a code snippet built from the source file, colored diff, console
  (Vitest), an optional `lumyn.meta / step / attach` API shared by both, JS and TS demos, tests and CI jobs. The core
  gained `codeFrameFromSource`, `createRuntimeApi` and keeping specs from different frameworks apart when merging.
- **Phase 3: in progress.** Done: history across runs with local storage by default (`.lumyn/history.json`, 20 runs),
  "since the last run" (new failures, fixed, still failing, new, removed), pass rate trend, flaky score (a retry, or
  a result that flips and flips back; a single fix or regression doesn't count), tests that got slower, a filter by
  change, the CI warning and documentation (including the CI cache). Failure groups for failures with the same cause
  (failure type + normalized message + code line), with a section in the summary and a filter. The per-test
  timeline of the last runs (result, duration and the error of each failure, marked as new, same or different) and
  the link from each run to its CI build. Still to do: `git` storage for history (and recipes for custom storage),
  choosing the run to compare with, Executive View with quality gates, README with images and a
  comparison table.
- **Review before continuing Phase 3 (Dec 2026).** Fixed: merging Cypress runs from several browsers kept only the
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

- **Cypress:** **version 16** and later only (earlier versions are not supported).
- **Browsers (CI test matrix):** Chrome, Edge, Firefox and **WebKit** (Safari's engine, through Cypress'
  `experimentalWebKitSupport` plus `playwright-webkit`). Electron (Cypress' default) is covered too.
- **Frameworks:** Cypress 16+, Playwright 1.42+, Jest 29+, Vitest 5+. CI runs the latest version of each one, and
  Jest also on 29. Playwright 1.42 is the first version with the `tag` and `annotation` test details that the
  adapter reads; versions between 1.42 and the latest are not run in CI (older Playwright releases don't start on
  current Node versions, so a job for the oldest one isn't practical).
- **JavaScript and TypeScript:** the adapters are published compiled (JS) with types (`.d.ts`). The framework itself
  transpiles `.ts` tests, so the report is the same either way.
- **Node:** 22+ (what Cypress 16 and Vitest 5 require, and what CI runs).

## Risks

- Report size (replay/video): record always, keep only failures, and compress.
- Big suites. Measured in Dec 2026 with `pnpm bench:report` (12 steps per test, 20 runs of history): 5,000 tests
  give a 16 MB HTML that opens in 0.4 s; 20,000 tests give 64 MB and open in 1.2 to 1.7 s (Chromium and WebKit).
  The interface holds up; the size is what to watch when replay data arrives.
- Collection overhead under about 5% of run time. It has not been measured yet: do it before the launch, and again
  when replay is added.
- WebKit in Cypress is still experimental: handle the differences without breaking the report (confirmed: no code
  frame and no source-mapped stack in errors; the rest of the report works).
- Cypress accepts only one handler per event in `setupNodeEvents`: document it and offer composition.
- Playwright: the reporter can't see the browser console, so an optional fixture captures it.
