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

1. Time-travel replay (rrweb in the AUT; by default it is kept only for failures)
2. Unified timeline: commands, network, console, exceptions, screenshots, video
3. Automatic "Why did it fail?" from heuristics (no AI)
4. Optional AI analysis (the user's own key, off by default)
5. Readable assertion diff (structural for objects/JSON)

### Flaky tests

6. Per-test flaky score based on history
7. Likely cause classification (timing, order, shared data, network, environment)
8. Quarantine through `lumyn.quarantine.json`
9. "Top 10 most expensive" ranking (wasted CI time)

### Painless history

10. Long-term history **without infrastructure of our own**: one JSON file (open format), and the team chooses where
    to keep it. **Decision (Dec 2026)**, replacing "local + cache only":
    - **`storage: 'local'` (default, no setup):** `.lumyn/history.json` in the project folder, works right away. On
      CI it can be kept with the CI cache, but caches expire (GitHub: 7 days without use), so it is a quick option,
      not a long-term one.
    - **`storage: 'git'` (recommended for teams and long-term history):** history lives in a branch of the project's
      own repository (`lumyn-history` by default, name configurable), one file per code branch. It is permanent,
      free, and works with any git host (GitHub, GitLab, Bitbucket, Azure Repos…) and any CI (GitHub Actions,
      Jenkins, GitLab CI, Bitbucket Pipelines…), as long as the CI can push. More runs by default (100 to 200 per
      branch), cleanup of branches with no run in N days (configurable), a retry on push conflicts, and a failed
      write never breaks the test run (it only warns). Bonus: with `branch: 'gh-pages'` plus GitHub Pages (or GitLab
      Pages), the report is published at a fixed link.
    - **Custom storage (S3, Azure Blob, a file server…):** no integration in the code. The docs give a recipe:
      download the file before the tests and upload it afterwards (`history.path`).
    - **Documentation:** push permission on CI with an example per provider (GitHub, GitLab, Bitbucket, Jenkins),
      optional publishing to Pages, and recipes for custom storage.
    - **CI warning:** if Lumyn detects a CI with no storage configured, it warns that history won't survive between
      runs and points to the documentation.
    - **Documentation required on delivery:** a "History" section in the `lumyn` README (default, `history.storage`,
      cache examples for GitHub Actions, GitLab, CircleCI, Azure DevOps and Jenkins, cache limitations) and the
      option in each adapter's table.
11. Trends: pass rate, duration regressions, new and removed tests

### Non-technical readers

12. Executive View: a "Ready for release" traffic light, a 0 to 100 health score, failures by business feature
13. Configurable quality gates (they also set the CI exit code)
14. Export to PDF / summary
15. Interface in pt-BR and en, light and dark theme

### Collaboration

16. Automatic PR comment (GitHub/GitLab)
17. Slack / Teams / Discord notifications
18. Failure triage (product / test / environment) plus a link to Jira/GitHub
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

| Phase                             | Delivery                                                                                                                                                           | Goal                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| **0. Foundation**                 | `lumyn` core, Cypress and Playwright adapters, a single HTML file with tests, status, error, steps, screenshots, videos, traces                                    | End to end working                             |
| **1. Solid base + Allure parity** | CI with a browser matrix, automated tests, Cypress on WebKit, attachments, tags, filters, charts, merging parallel runs                                            | Nothing basic missing, no regressions          |
| **2. Unit tests**                 | `jest-lumyn-reporter` and `vitest-lumyn-reporter` adapters, optional `lumyn.step()` API                                                                            | Cover unit/integration tests too, in JS and TS |
| **3. Differentiators**            | rrweb replay, timeline with network/console, history, flaky score, clustering, Executive View, README with interface images/GIFs and a competitor comparison table | The launch "wow"                               |
| **4. Team**                       | PR comment, notifications, quality gates, triage, quarantine                                                                                                       | Daily use on CI                                |
| **5. Platform**                   | More adapters (WebdriverIO…)                                                                                                                                       | Scale                                          |

Recommended public launch: at the end of Phase 3.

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
  (failure type + normalized message + code line), with a section in the summary and a filter. Still to do: `git`
  storage for history (and recipes for custom storage), replay, Executive View, README with images and a comparison
  table.
- **Off the roadmap (Dec 2026): Lumyn Server.** The project stays without infrastructure of its own: a static report
  plus history in an open-format file. A multi-project dashboard could be built on top of those files in the future,
  if there is real demand.

## Compatibility

- **Cypress:** **version 16** and later only (earlier versions are not supported).
- **Browsers (CI test matrix):** Chrome, Edge, Firefox and **WebKit** (Safari's engine, through Cypress'
  `experimentalWebKitSupport` plus `playwright-webkit`). Electron (Cypress' default) is covered too.
- **Frameworks:** Cypress 16+, Playwright 1.40+, Jest 29+, Vitest 5+.
- **JavaScript and TypeScript:** the adapters are published compiled (JS) with types (`.d.ts`). The framework itself
  transpiles `.ts` tests, so the report is the same either way.
- **Node:** 18+.

## Risks

- Report size (replay/video): record always, keep only failures, and compress.
- Collection overhead under about 5% of run time: measure it from Phase 0 on.
- WebKit in Cypress is still experimental: handle the differences without breaking the report (confirmed: no code
  frame and no source-mapped stack in errors; the rest of the report works).
- Cypress accepts only one handler per event in `setupNodeEvents`: document it and offer composition.
- Playwright: the reporter can't see the browser console, so an optional fixture captures it.
