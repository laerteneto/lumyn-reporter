# Lumyn Reporter: product plan

> Brand: **Lumyn** ("it lights up why the test failed") · npm packages: `@lumyn/core` (core), `@lumyn/cypress`,
> `@lumyn/playwright`, `@lumyn/webdriverio`, `@lumyn/jest` and `@lumyn/vitest` (adapters)

## Positioning

Allure's strength is being framework-agnostic, and that is also its weakness: it treats Cypress as "just another
adapter". Allure 3 (TypeScript) already dropped Java and added a history file, so competing on "easy to install"
alone is not enough.

**Lumyn is the reporter that understands each framework from the inside and that anyone on the team can read.**

The architecture is the same as Allure's: **one shared core** (format, report, interface, CLI) and **one thin adapter
per framework**. Unlike Allure, the adapter generates the report at the end of the run (no extra step).

| Allure's weak spot                                   | Lumyn's answer                                                                                                                                 |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| On failure: a stack trace, a screenshot, maybe video | **Failure replay** (DOM you can browse command by command, like Cypress Cloud's Test Replay, which needs Cypress Cloud and a Chromium browser) |
| Flaky = "passed on retry"                            | **Flakiness engine**: score, trend, likely cause, quarantine                                                                                   |
| The same error scattered across many tests           | **Failure groups** by error signature                                                                                                          |
| An interface for technical people                    | **Two modes**: Executive View and Debug View                                                                                                   |
| Comparing runs takes work                            | **Run diff**: new failures, fixed, still failing, slower                                                                                       |
| Network/console missing or as loose attachments      | **Network, console and app errors** in sync on the timeline                                                                                    |
| Little help with "why is it flaky?"                  | **Bad practice detector** (`cy.wait(ms)`, brittle selectors, asserts close to the timeout)                                                     |

## Differentiating features

Each item ends with its status: done, the phase it belongs to (see [Roadmap](#roadmap)), or no date. "No date" means
wanted, but waiting for what users ask for after the launch: each one is described under [Future
roadmap](#future-roadmap-no-date). How each done item was delivered is in [docs/history.md](docs/history.md#feature-delivery-notes).

### Deep debugging

1. Time-travel replay (rrweb in the AUT; by default it is kept only for failures), played inside the report in sync
   with the timeline, for Cypress, Playwright and WebdriverIO. Playwright also records a trace with DOM snapshots,
   and the report shows the command that opens it. _Done (Dec 2026)._
2. Unified timeline: commands, network, console, exceptions, screenshots, video. _Done (Dec 2026). No date: syncing
   the video, which stays in its own section, with the timeline._
3. Automatic "Why did it fail?" from heuristics (no AI). Beyond the failure category, a pre-analysis of each failure
   with a **likely root cause** and a **suggested fix**, from rules over data Lumyn already collects. Examples: an
   element not found right after a navigation points to a missing wait; an element covered by another points to a
   modal or overlay; a 5xx request or a console error just before the failure points to the application; "started
   failing at commit X", "fails only on Firefox" and "same error in 5 tests" come from the history and the failure
   groups. It works offline, with no setup and no cost. Each rule has a fixed text, so the suggestion is general:
   the rules don't read the logic of the user's code. _Done (Dec 2026), documented in the `@lumyn/core` README,
   section "Likely cause and suggested fix", with a notice next to each suggestion in the report._
4. Hand the failure to the AI the user already has, with no integration to maintain (Dec 2026 decision). The same
   text is offered in two ways:
   - a **"Copy for AI" button** on each failed test, with the error, steps, code frame, console and the test's
     history, ready to paste into any assistant;
   - a **`failures.md` file** written next to the report with every failure of the run in that format. Coding
     assistants already read project files, so "read `lumyn-report/failures.md` and fix it" works with any of them,
     and the assistant can see the application code to propose a real fix.

   Not planned: calling an AI provider with the user's key, and an MCP server. Both add dependencies, upkeep and
   privacy concerns that the file and the button avoid. _Done._

5. Readable assertion diff. _Done: expected and received values are colored like in a terminal (Jest, Vitest,
   Playwright). No date: a structural diff for objects and JSON._

### Flaky tests

6. Per-test flaky score based on history. _Done._
7. Likely cause of a flaky test (timing, order, shared data, network, environment). _No date._ The bad practice
   detector (`cy.wait(ms)`, brittle selectors, asserts close to the timeout) is the part that comes first. _Done:
   the detector (Dec 2026), documented in the `@lumyn/core` README, section "Test practices to review". The rest of
   the item has no date._
8. Quarantine through `lumyn.quarantine.json`. Each entry can say what kind of problem it is (product, test or
   environment) and link its issue, which covers the main need of the triage (item 18). _Done (Dec 2026)._
9. "Top 10 most expensive" ranking (wasted CI time). _No date._

### Painless history

10. **Where the history is kept.** Long-term history without infrastructure of our own: JSON in an open format, and
    the team chooses where to keep it: `storage: 'local'` (default, no setup, the last 20 runs), `storage: 'git'`
    (a `lumyn-history` branch of the project's repository, recommended for teams) or a recipe for custom storage.
    _Done._
11. **What the report shows from the history.** The comparison happens inside the report of the current run: what
    changed since the last run (or any run the report embeds), the pass rate trend with links to each CI build, and
    a timeline of the last runs of each test. Publishing the latest report is a docs recipe. _Done._

### Non-technical readers

12. Executive View: a "Ready for release" traffic light with its reasons, a 0 to 100 health score and the features
    with failures. _Done._
13. Configurable quality gates (`gates` option, CLI flags, `lumyn gate`). _Done._
14. Export to PDF and CSV. _Done (Dec 2026)._
15. Interface in pt-BR and en, light and dark theme. _Done._

### Collaboration

16. Automatic PR comment on GitHub (`lumyn comment`). _Done (Dec 2026)._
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
  webdriverio/ @lumyn/webdriverio WebdriverIO 10+ adapter: service (launcher + worker), reporter, optional runtime API
  jest/        @lumyn/jest        Jest adapter: reporter + optional runtime API
  vitest/      @lumyn/vitest      Vitest adapter: reporter + optional runtime API
  schema/      @lumyn/schema (private)    Types for the results format, bundled into `@lumyn/core`
  report/      @lumyn/report (private)    React + Vite UI built into a single index.html, bundled into `@lumyn/core`
examples/
  shop-app/          Shared demo app
  cypress-demo/      Cypress demo
  playwright-demo/   Playwright demo (Chromium, Firefox, WebKit)
  webdriverio-demo/  WebdriverIO demo (Chrome, Edge, Firefox)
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
- **WebdriverIO** (service): one entry in `services`. The launcher cleans the results and generates the report; in
  each worker the service adds the reporter (tests, attempts, errors) and gathers what the reporter is not told:
  the commands as the test wrote them, assertions, a screenshot per failure, and the console, the requests and the
  replay through WebDriver BiDi.
- **New frameworks**: only a thin adapter on top of the `@lumyn/core` API.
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
| **6. Platform**                   | More adapters. WebdriverIO released in Dec 2026 (0.14.0); the others have no date, see below                                                                                                                     | Scale, after the launch                        |
| **7. README showcase**            | Screenshots/GIFs of the interface and the competitor comparison table in the README                                                                                                                              | Show what Lumyn does, with the final interface |
| **7.1. No Electron**              | Remove Electron from the code, the demos, CI and the docs (Cypress is dropping it)                                                                                                                               | Nothing tied to a browser on its way out       |

Where it stands: **Lumyn was launched in Dec 2026, with version 0.11.1.** Phases 0 to 5, 7 and 7.1 are done, and
Phase 6 has one adapter built after the launch (WebdriverIO, released with 0.14.0) and no date for the others. There
is no planned phase after the launch: what comes next is chosen from the [Future roadmap](#future-roadmap-no-date),
by what users ask for in issues and by what real use shows. The history of each phase, the order of the work and the
repository automation (Dependabot, CodeQL, release-please) are in [docs/history.md](docs/history.md).

## Future roadmap (no date)

These items are wanted but not scheduled. Lumyn launched in Dec 2026 with only what was built and validated, and the
order from here comes from what users ask for (issues, discussions, the frameworks they use). Each item says what it
is, why it would help and what it would take. When one is picked, it moves to a phase in the roadmap table and its
status changes in the list of features above.

### More adapters (Phase 6)

Cypress, Playwright, WebdriverIO, Jest and Vitest cover most JavaScript test suites. Each new framework is a thin
adapter on top of the `@lumyn/core` API, like the five that exist, but it also needs its own demo, a CI job and real
tests on that framework before it is called supported. Candidates, in no order:

- More of WebdriverIO: mobile apps through Appium and multiremote sessions. The adapter built in Dec 2026
  covers Mocha, Jasmine and Cucumber on Chrome, Edge, Firefox and Safari.
- Mocha: the classic test runner for Node and the browser, still common in older projects and in libraries.
- Cucumber.js: tests written in Gherkin (`Given / When / Then`), where each scenario and step would show up in the
  report with its business wording. Related to the Gherkin integration below.
- The Node test runner (`node --test`): the test runner built into Node, with no dependency to install, used more
  and more by libraries.
- TestCafe: end-to-end tests without WebDriver, still used by teams that adopted it before Playwright existed.
- Nightwatch: end-to-end tests on WebDriver, popular in some older suites.
- Jasmine and Karma: unit tests that run in real browsers, common in older Angular projects.
- Detox: end-to-end tests for React Native apps on iOS and Android simulators.

### Other CI providers

Decided in Dec 2026: Lumyn is built, tested and validated on GitHub Actions only, to keep the project simple. The
code reads the branch, the commit and the build link only from GitHub Actions (any other CI is just "a CI", from the
`CI` variable), and `lumyn comment` only posts on GitHub pull requests. Examples for other providers live in
`docs/other-ci-providers.md`, marked as not tested.

Real support for another provider means reading its environment variables (branch, commit, link to the build), its
comment API where it has one, and a way to run it for real in this repository's checks before calling it supported.
Candidates: GitLab CI (including the comment on merge requests, the closest to what GitHub has today), Jenkins,
Bitbucket Pipelines, CircleCI, Azure DevOps, Buildkite and TeamCity.

### Slack, Teams and Discord notifications (item 17)

A short message in the team's chat at the end of a CI run: the traffic light, the counts, what changed since the
last run and a link to the report. It helps teams that don't live in pull requests, such as a nightly run on the main
branch that nobody watches. It waits because each service has its own message format and needs a real workspace to
be tested. The text already exists: `summarizeRun`, used by the pull request comment, would be sent to a webhook
the user configures. Until then, the pull request comment makes GitHub notify whoever follows the pull request.

### Failure triage (item 18)

Recording a decision for each failure: is it a bug in the product, a problem in the test, or the environment (CI,
network, test data)? Each decision would carry a link to its issue in Jira or GitHub, and the report would show it
on the failure in later runs, so the team doesn't investigate the same failure twice. It waits because the report is
a static file and cannot save anything: people would copy the decision from the report into a file in the
repository and commit it, and Lumyn would have to recognize the same failure in later runs. That is a lot of design
for a flow that may not feel good without a server. In the meantime, each quarantine entry can carry the kind of
problem and the issue link.

### Structural diff for objects and JSON (item 5)

When an assertion compares two objects or two JSON documents, show only the fields that differ, as a tree, instead
of the two full values side by side. Today the expected and received values are colored like in a terminal, which
works for short values but gets hard to read for big API responses.

### Likely cause of a flaky test (item 7)

A test that passes and fails without any code change is flaky. Lumyn already gives each test a flaky score and points
to bad practices in its code (fixed waits, brittle selectors, assertions close to the timeout). The rest of the item
would guess the kind of cause from the history: it fails only when run after a certain other test (order), only in
parallel runs (shared data), only with slow requests (network), only on one browser or machine (environment), or at
random with timeouts (timing). Like the failure pre-analysis, it would be fixed rules, with no AI.

### Ranking of the most expensive tests (item 9)

A "top 10" of the tests that cost the most CI time: the slowest ones, the ones retried most often and the flaky ones
whose retries add up over many runs. It shows where an hour of work saves the most minutes on every build. The
history already has the durations and the retries, so it is mostly a new section in the Insights tab.

### `npx lumyn init` (item 22)

A command that sets Lumyn up in an existing project: it finds the framework, installs the right adapter, adds it to
the config file (`cypress.config`, `playwright.config`, `jest.config`, `vitest.config`) and, if asked, writes a
GitHub Actions workflow with the history, the gate and the pull request comment. Today this is done by hand by
following the README, which takes a few minutes but is where new users are most likely to give up.

### Integrations (item 23)

Reading what other popular tools produce and showing it in the report:

- cypress-axe and other accessibility checkers: the accessibility violations of each page, with the element and the
  rule, next to the test that found them.
- Cucumber and Gherkin: show features, scenarios and steps with their business wording, for tests written that way
  through Cypress or Playwright plugins. Related to the Cucumber.js adapter above.
- Visual testing: when a screenshot comparison fails, show the expected image, the new one and the difference
  between them, side by side, inside the test.

### Video in the timeline (item 2)

The video of a test stays in its own section. Syncing it with the timeline would make a click on a step jump to that
moment of the video, the way it already works with the replay. Useful mostly for tests without a replay, such as
Playwright tests that don't use the fixture.

### Considered and left out

These were discussed and set aside on purpose. Bring one back only if real use asks for it:

- Lumyn Server, or a dashboard across projects: the project stays without infrastructure of its own. A dashboard
  could be built later on top of the history files, if there is real demand.
- Calling an AI provider, or an MCP server: Lumyn prepares the failures for the AI the user already has
  (`failures.md` and "Copy for AI") and stays free, with nothing to set up.
- Publishing the last N full reports in a branch: the timeline inside the current report covers the need, and old
  reports stay with their CI builds.

## Compatibility

- **Browsers (CI test matrix):** Chrome, Edge, Firefox and **WebKit** (Safari's engine, through Cypress'
  `experimentalWebKitSupport` plus `playwright-webkit`).
- **Frameworks:** Cypress 16+ (earlier versions are not supported), Playwright 1.42+, WebdriverIO 10+ (with Mocha, Jasmine or
  Cucumber; on Chrome, Edge and Firefox), Jest 29+, Vitest 5+. CI runs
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
- Collection overhead under about 5% of run time: measured with `pnpm bench:overhead` on every adapter (Dec 2026),
  the replays included. The highest is WebdriverIO, about 10 ms per test, almost all of it the recording for the
  replay. Still to be measured: a suite with heavy API traffic (the demos make one request) and an application with
  a large, busy page (the demo page is tiny). Every measurement is in
  [docs/history.md](docs/history.md#collection-overhead-measurements).
- `git` storage depends on the CI being allowed to push (token permissions, protected branches). A refused push only
  warns. On GitHub Actions it is checked by this repository's CI, which saves the history of its merged report.
- Replay fidelity: rrweb rebuilds the DOM, so canvas, iframes from another origin and some styles may not look the
  same as in the real page. Check it on real applications before promising it.
- WebKit in Cypress is still experimental, and its behavior can change between versions. Today errors come without
  a code frame and without a source-mapped stack; the rest of the report works.
