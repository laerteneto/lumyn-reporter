# Lumyn: context for Claude

Lumyn is a test report that aims to beat Allure: an interface that non-technical people can read, with the depth
developers need for debugging (steps, errors with code, screenshots, videos, traces, history, flaky tests). Full
vision, differentiators and roadmap: [PLAN.md](PLAN.md). Usage and development: [README.md](README.md).

## How to work on this project

The user's general preferences (language, Git, Conventional Commits, pull requests, npm publishing, writing) live
in their `~/.claude/CLAUDE.md`. This file only holds what is specific to Lumyn.

- commitlint checks commit messages (the `commit-msg` hook and CI). Suggested scopes: lumyn, cypress, playwright,
  report, schema, demo, ci, deps, release.
- A squash merge writes its commit on GitHub, past the `commit-msg` hook, and CI lints it once it lands on `main`
  (the "Conventional Commits" job). Keep its title as the pull request title and every line of its body at 100
  characters or less, or merge with an empty body (`gh pr merge <n> --squash --delete-branch --body ""`).
- Before handing over any change, run `pnpm check` (types, ESLint, Prettier, Markdown, tests).
- **A user-facing feature is only done when it is documented** (the README of the affected package and, for CI
  setup, the CI guide in `@lumyn/core`). Example: history documents the local default, the `history.storage` option, the
  GitHub Actions cache example and the CI warning, which links to that documentation.
- The user decides names and scope. Ask before changing package names or the roadmap.
- For UI and design work (the report app in `packages/report`, or a new page), use the `impeccable` skill, even when
  building something new. Use another design skill only when the user names it. `.claude/skills/impeccable` and
  `.claude/agents/impeccable-*.md` come from `npx impeccable install` (refresh them with `npx impeccable update`), so
  the linters and Prettier ignore them; don't edit them by hand. Its hooks are in `.claude/settings.json`, shared
  with the team. After `npx impeccable update`, check `.claude/settings.local.json`: the installer writes its hooks
  there, and if it adds them again they run twice. Remove those entries (the whole file if nothing else is in it),
  then run `pnpm check`. The product context it works from is `packages/report/PRODUCT.md` (users, purpose, brand
  commitments, WCAG 2.2 AA); its critique and audit snapshots go to `packages/report/.impeccable/`, which git,
  Prettier and markdownlint ignore.

## Decisions already made

- **Same architecture as Allure, in a monorepo**: a shared core plus a thin adapter per framework.
  - `@lumyn/core` (packages/lumyn): the published core with the types, `ResultsWriter`, `writeReport`, the HTML interface
    and the `lumyn` CLI.
  - `@lumyn/cypress` (packages/cypress), `@lumyn/playwright` (packages/playwright),
    `@lumyn/jest` (packages/jest) and `@lumyn/vitest` (packages/vitest): the adapters.
  - `@lumyn/schema` and `@lumyn/report` are private and get bundled into `@lumyn/core` at build time.
  - Every published package lives in the npm org `lumyn` (Dec 2026 decision): npm refused the name `lumyn` (too
    similar to `luxon`), and the user wanted all names under one scope. Folders keep their names (`packages/lumyn`
    for `@lumyn/core`) and the CLI command is still `lumyn`. New adapters follow the same pattern
    (`@lumyn/webdriverio`). The first `0.1.0` also went out under the old unscoped names
    (`cypress-lumyn-reporter` and the other three) before the switch.
  - Unlike Allure, the adapter generates the report by itself at the end of the run.
- **No Electron (Dec 2026 decision, Phase 7.1 in PLAN.md, done)**: Cypress is going to drop it, so the user wants no
  use or mention of Electron anywhere in the project (code, demos, CI, tests, docs). Don't add new ones. A plain
  `cypress run` picks it as the default browser, so every Cypress command of the project names a browser
  (`pnpm demo:cypress` and `pnpm bench:overhead` run on Chrome, which has to be installed).
- **Cypress: version 16+ only.** No compatibility with older versions.
- **Browsers to cover**: Chrome, Edge, Firefox and WebKit (Safari), in both Cypress and Playwright.
- **Unit tests (Phase 2)**: adapters for Jest and Vitest, right after Phase 1. Confirmed names:
  `@lumyn/jest` and `@lumyn/vitest`.
- **Images in the README**: the user wants screenshots/GIFs of the interface in the README. They were left for the
  last phase (Phase 7), since earlier images would go out of date. Done: seven images in `docs/images`, retaken
  with `pnpm readme:images` (the Cypress demo on Chrome with a made-up history; `pr-comment.png` is a screenshot of
  a real comment on GitHub, taken by hand). The root README uses relative paths; the package READMEs use
  `raw.githubusercontent.com` URLs, because npm does not serve files from outside the package. Retake the images
  when the interface changes.
- **Comparison table in the README**: the user wants a very simple table with Lumyn's main advantages over
  competitors (Allure, Mochawesome, the Playwright HTML report, Cypress Cloud, ReportPortal…). Do it together with
  the images (Phase 7): list only what is already done, and check each competitor feature against official sources
  before publishing.
- **GitHub bots** (see PLAN.md › Repository automation): done before Phase 3. Dependabot (`.github/dependabot.yml`,
  groups, `chore(deps): …` commits, no auto-merge) instead of Renovate; CodeQL (`.github/workflows/codeql.yml`), a
  labeler per package and issue/PR templates. The Playwright Docker image tag in `ci.yml` is bumped by hand together
  with `@playwright/test`. On GitHub: Dependabot alerts and security updates, and "Private vulnerability
  reporting". release-please (`.github/workflows/release.yml`): one version for the five packages and one
  CHANGELOG at the root, because `packages/report` and `packages/schema` ship inside `@lumyn/core` and release-please
  assigns commits by folder. First release `0.1.0`, quiet (no announcement). Merging the release PR publishes to
  npm, so it counts as a release. npm access is trusted publishing (the `release.yml` workflow is linked to each
  package on npmjs.com). The npm org `lumyn` protects the `@lumyn/*` names (created by the
  user); don't publish empty placeholder packages. `0.1.0` was published by the user from their machine (trusted
  publishing can only be set up on a package that exists, so it has no provenance); from `0.2.0` on, CI publishes
  the five packages with provenance and the trusted publishers are validated.
- **JS and TS**: every adapter must work in JavaScript and TypeScript projects (publish compiled JS plus `.d.ts`).
  The demos mix both on purpose: Cypress has the support file and `login.cy.ts` in TS and the rest in JS; Playwright
  has `login.spec.js` in JS (checked with `checkJs`) and the rest in TS.
- **Quality gates**: ESLint (flat config, typescript-eslint, react-hooks), Prettier, markdownlint-cli2, `tsc` on
  packages, tests and demos, Husky + lint-staged + commitlint. CI runs all of them before the demos.
- **Interface**: a single self-contained HTML file (opens via `file://`); EN (first) and PT; light and dark theme; a
  large test detail panel (it takes almost the whole screen on narrow screens); the summary shrinks when a test is
  open. Simple first, depth on request (Dec 2026 review, with Cypress Cloud as the reference the user likes): the
  test detail starts with the error and the likely cause, and the table of the test's last runs is closed
  (`test-timeline-toggle`); the filter menus of the test list sit behind a "Filters" button and open by themselves
  when the overview sets a filter; the right panel has three tabs instead of a sidebar (`OverviewTab` in
  `Overview.tsx`, kept in `App.tsx` and in the link as `#/insights` and `#/run`): Overview (verdict, comparison,
  failures, failure reasons, flaky), Insights (trend, most unstable, slower, practices, slowest, tags, features) and
  Run (specs, environment); a click on a past run of the trend picks it as the compared run and goes back to the
  Overview tab, and the link to its CI build is next to the "Compared with" menu. No settings section: there is
  nothing to configure in a static report. A merged report lists specs by framework, then file, then browser
  (`loadResults`). Refined in Dec 2026 with the Impeccable skill (critique 26/40, then 30/40):
  - The top of the report (`Summary.tsx`) leads with the traffic light and the health score ("How is it calculated?"
    opens the explanation in place); the run's numbers follow, and the status counts partition the tests: passed
    means passed without a retry, so passed, flaky, failed and skipped add up to the total (the `passed` filter
    follows). The overview keeps the reasons as "Release checks". No donut and no stat cards.
  - A failure in quarantine looks the same everywhere: grey, with the quarantine mark, listed last, and left out of
    the Overview tab number, the red counts of the test list and the Run tab; the comparison says "(1 in
    quarantine)". A failure reason lists failed tests only, like its count.
  - Text colours: the `text-muted` and `text-subtle` tokens of `styles.css` (AA in both themes), never slate-400/500
    for text. Violet is for links, focus, selection and the main action only. One focus ring for every control.
  - The test detail: status, severity and owner under the title, then the error (Cypress's wrapper around an
    application error folded, `errorHeadline`), the likely cause, the history, the replay (it opens and plays from
    the failing step) and the timeline; "About this test" (tags, epic, description, links) after them. The stack
    trace marks the project's first frame (`stackFrames`); a test skipped because a hook failed says which test
    (`skippedByHook`).
  - Below `lg` the test list folds into a "Tests (n)" bar: a filter set from the overview or the counts unfolds it
    and scrolls to it, and opening a test folds it and moves the focus to the title. The page never scrolls past
    the panels on wide screens (cards are `relative` so screen-reader-only text stays inside them).
  - Keyboard: one tab stop for the whole test list (arrows and `j`/`k` move, the focus follows the selection), a
    "Skip to the details" link first, the overview tabs follow the WAI-ARIA tabs pattern, and focus moves to an
    opened test's title and back to the tab on close.
  - "Export" in the header (`ExportMenu.tsx`, Dec 2026, item 14 of PLAN.md): "Summary in PDF" calls `window.print()`
    and "All tests in CSV" downloads a file (`export.ts`). The user chose the browser's print window over a PDF
    library in every report (simpler and lighter; the cost is one more click). `PrintSummary.tsx`, next to `App` in
    `main.tsx`, is what any print of the page gives: always light, 10 tests per list, only the likely cause (the
    suggested fix points at things that are not on paper). The CSV follows the language, uses `;` in Portuguese and
    neutralizes cells that would run as formulas. Its columns are listed in the `@lumyn/core` README.
  - The header shows when the tests ran; the generation date only when the report was generated later.
  - Accessibility is a documented selling point (the "Accessibility" section of the `@lumyn/core` README, WCAG 2.2
    AA). Keep what it says true: the contrast is guarded by a browser test (`lowContrastText` in
    `packages/lumyn/e2e/helpers.ts`), and the keyboard paths by the tests of `interactions.spec.ts`.
- **CI: GitHub Actions only** (Dec 2026 decision, to keep the project simple). `detectCi` reads branch, commit and
  build link from GitHub Actions only; any other CI is a generic `{ provider: 'CI' }` from the `CI` variable, which
  is enough for the history warning and for the `git` storage to push. `lumyn comment` only posts on GitHub. Don't
  add code, tests or README examples for other providers: their untested examples live in
  `docs/other-ci-providers.md` (marked as not tested), and real support for them is a no-date wish under "Other CI
  providers" in PLAN.md.
- Repository: folder `lumyn-reporter`, GitHub <https://github.com/laerteneto/lumyn-reporter> (the folder and repo
  name don't change the npm package names).

## Current state

- **Launched in Dec 2026 with 0.11.1.** Phases 0 to 5, 7 (README images and comparison table) and 7.1 (no
  Electron) are done; Phase 6 (more adapters) has no date. There is no planned phase after the launch: what is
  wanted is described, item by item, under "Future roadmap (no date)" in PLAN.md, and the order comes from what
  users ask for. PLAN.md is the source of truth: each of the 23 features there ends with its status (done, a phase,
  or no date). Keep those statuses and the Future roadmap up to date when something is picked or delivered, and
  give every new no-date item a description there.
  - **Done in Phase 3:** local history (`history.ts` in the core: `analyzeHistory`, `flakyScore`, `updateHistory`;
    the `history` option in all 4 adapters; CLI `--history`), failure groups (`grouping.ts`: signature = category +
    normalized message + `file:line`), the per-test timeline (`TestTimeline.tsx`; history results carry `e`, a short
    error, and `k`, an error key without the failing line), the link from each run to its CI build, and the `git`
    storage (`history-git.ts`, CLI `--history-storage git`), and the "Compared with" menu (the change of each test
    comes from `testChange` in `@lumyn/schema`, shared by the core and the UI; `removedSince` holds the removed tests
    per older run), and the Executive View with quality gates (`quality.ts`: `healthScore`, `evaluateQuality`,
    stored as `report.quality`; the verdict and the score at the top of the report (`Summary.tsx`), the reasons in
    `ExecutiveSummary.tsx`; the `gates` option in all 4 adapters, CLI flags and `lumyn gate`, which exits with 1 on
    red). The health score formula is documented in the `@lumyn/core` README and must stay in sync with
    `SEVERITY_WEIGHTS`.
  - **Phase 4, in this order:** "Copy for AI" + `failures.md` (done: `failures.ts` in `@lumyn/schema`, shared by
    the core, which writes the file, and the UI buttons), the pre-analysis by rules (done: `analysis.ts` in the core,
    `analyzeFailures` fills `test.analysis` with rule ids and evidence and runs again after the history is added;
    English texts in `hintText` in `@lumyn/schema`, Portuguese in `i18n.tsx`; `FailureAnalysis.tsx` in the test
    detail), the bad practice detector (done: `practices.ts` in the core, `checkPractices` fills `test.practices` for
    Cypress and Playwright specs, using the framework of each spec's run; texts in `practiceText` in `@lumyn/schema`
    and in `i18n.tsx`; `TestPractices.tsx` in the test detail and the overview), the unified timeline (done:
    `buildTimeline` in `packages/report/src/timeline.ts` merges the steps, the requests, the console and the
    screenshots of an attempt by time, and `AttemptTimeline.tsx` replaced the separate steps and console sections;
    `attempt.requests` holds method, URL, status and times, never headers or bodies), the Cypress replay (done:
    `attempt.replay` points to a gzipped script file written by `ResultsWriter.writeReplay`; `ReplayPlayer.tsx`
    plays it with rrweb's replayer and stays in sync with the timeline; links to a step and to a moment of the
    replay), and the Playwright replay (done: the optional fixture records the page, `recording.ts` in the adapter
    holds what the fixture and the reporter share, and the file format, the writer and the player are the ones of
    Cypress). Every Phase 4 item is done. Phase 5 (team features) is in progress, in the order listed under the roadmap
    table in PLAN.md. The PR comment on GitHub is done: `lumyn comment` (CLI only), `summary.ts` in the core
    (`summarizeRun` gives the data, `summaryMarkdown` the text),
    `comment.ts` (GitHub REST calls with `fetch`, the event file for the PR number, the job summary). One comment per
    key, found by the hidden `commentMarker` line and updated on each run; posting only warns, never fails the build;
    `@name` and `#12` in titles get a zero-width space so nobody is notified. The `merged-report` job in `ci.yml`
    runs it, so every pull request of this repository checks it against the real API. Notifications (Slack, Teams,
    Discord) left Phase 5 and have no date (Dec 2026: they can't be tested for real now); when they come back they
    reuse `summarizeRun`. Failure triage left Phase 5 too and has no date (too much interface and file format
    design for a static report): the quarantine entries carry the kind of problem (product, test, environment) and
    the issue link instead. Quarantine (the last item of Phase 5) is done: `lumyn.quarantine.json` in the project
    root lists tests by spec file and full title; `quarantine.ts` in the core reads it (`loadQuarantine`, never
    throws, a bad entry is skipped with a warning) and marks the tests (`applyQuarantine`, called in `buildReport`
    before the stats and the quality); `inQuarantine` in `@lumyn/schema` is the one check used by the score, the
    gates, the stats, the summary and the UI. A quarantined test counts for nothing in the health score and the
    traffic light whatever its result, but stays "failed" in the numbers (`stats.quarantined`). After `until` the
    quarantine is `expired` and the test counts again. An entry is "unmatched" only when its spec file ran. The
    4 adapters take `quarantine` (a path or `false`) and the CLI `--quarantine` (repeatable) / `--no-quarantine`.
    UI: `QuarantinePanel.tsx`, a list filter and lines in `ExecutiveSummary.tsx`. Each demo has a quarantine file
    and `lumyn.expected.json` marks the test with `"quarantine": true`. The rule
    tables in the `@lumyn/core` README ("Likely cause and suggested fix", "Test practices to review")
    must stay in sync with the rules. The demo verifier fails on practices in a test that `lumyn.expected.json` does
    not list, so a new rule that flags a demo test needs its entry there.
  - **Before the announcement (done):** the `git` history push is checked on GitHub Actions by the `merged-report` job of
    this repository's CI (it writes to `lumyn-history`). Releases are automated with release-please. The collection overhead was measured (Dec 2026, see
    PLAN.md › Risks) and is under 5%, the replays included. For Playwright, `pnpm bench:overhead` turns the
    recording off on the "without" side, since the demo tests import the fixture either way. The browser tests of
    the report's controls and the last read of the READMEs are done (Dec 2026), and the announcement followed.
  - **What the user wants from history:** the comparison happens inside the report of the current run, with no need
    to open older reports. Publishing the last N full reports in a branch was considered and left out (more options
    for the user, heavier repository, more code); ask before bringing it back.
  - **History storage (PLAN.md, item 10):** `local` (default) + `git` + recipes for custom storage. Decisions for
    `git`: a `lumyn-history` branch in the project's own repo, one small file per run in a folder per code branch,
    only CI writes (local runs read), a new code branch starts from the main branch's history, 100 runs per branch
    and 90 days without a run before cleanup (both configurable), a failure never breaks the test run, and the CLI
    gets the same option. The report embeds the 30 most recent runs of each test. Publishing the report on Pages is
    a docs recipe, not an option in the code (no `branch: 'gh-pages'`).
  - **After the launch (no date, Dec 2026 decisions):** more adapters (Phase 6), other CI providers,
    notifications, failure triage and the other no-date features, each described under "Future roadmap (no date)"
    in PLAN.md. Let what users ask for decide the order, and ask the user before starting one.
  - **Decided against:** Lumyn Server (the user wants simple infrastructure), an MCP server, and calling an AI
    provider from Lumyn.
  - Adapters: Cypress, Playwright, Jest and Vitest. Tests: `pnpm test` (Vitest, 224 tests, including `packages/report/test` for the report's pure helpers) and `pnpm test:ui`
    (Playwright, `packages/lumyn/e2e`: opens a generated report from disk in Chromium, Firefox and WebKit; needs
    `pnpm build` first). `report.spec.ts` checks what each feature shows; `interactions.spec.ts` checks the controls
    (status tabs and the counts at the top, filter menus, search, keyboard shortcuts, theme and language, the parts of a test, a
    merged report, a narrow screen, a run with no failures). Wait for the report to be on screen before pressing a
    key. The shortcuts are registered in a layout effect of `App.tsx`, so they exist as soon as the report is on
    the page: with a plain effect a key pressed right after the first paint was lost (a WebKit test in CI lost one).
  - Demos checked by `scripts/verify-report.mjs` against `examples/*/lumyn.expected.json`: Cypress on Chrome, Edge,
    Firefox and WebKit; Playwright on Chromium, Firefox and WebKit; Jest; Vitest.
  - CI (`.github/workflows/ci.yml`): quality gates, Conventional Commits, browser matrix, unit test demos (Jest also
    on its oldest supported version, 29), the report opened from disk in three browser engines, and a merged report
    of all frameworks as an artifact. A `changes` job skips the demo jobs when only docs changed (`*.md`, licenses,
    issue templates, the `marketing/` folder); the quality gates and the commit check always run.
  - `marketing/` holds the user's promotional images (LinkedIn cover and the like). Nothing in the project uses it,
    it is not in any package, and the README images stay in `docs/images`.
  - Supported versions: Node 22+, Cypress 16+, Playwright 1.42+, Jest 29+, Vitest 5+. Change the `engines` and
    `peerDependencies` only together with what CI runs.

## Technical pitfalls found so far

- **Cypress 16 closed the internal `cy.task` channel** (`run:privileged`). The support file sends data to Node
  through a **synchronous** XHR to a local HTTP server started by the plugin; the port reaches the browser through
  `config.expose` / `Cypress.expose()` (not `Cypress.env`). Any page open in a browser of the machine can reach that
  port, so the address carries a random token made for each run (`TOKEN_KEY`, exposed like the port), and
  `parseMessage` keeps only the fields of the protocol: a message must never set what the plugin works out (the
  status of a test, the path of a file).
- **Cypress logs every `xhr`/`fetch` request in the Command Log**, so there is only one message per attempt (in
  `test:after:run`) and the support file filters out the collector's own URL. Those logs (`name: 'request'`) become
  `attempt.requests`, not steps. Cypress sends their `log:changed` late, sometimes during the next test: the support
  file keeps the live log from `log:added` and reads `log.toJSON()` at the end of the attempt for the status, and a
  `log:changed` for an unknown id never starts a request. The log's `updatedAtTimestamp` moves when the test ends,
  so the duration comes from when the first answered `log:changed` arrived. A request still open at the end of the
  attempt is sent without a status and kept in `openRequests`: if its answer is reported before the next test
  starts, a `request:update` message completes it in the collector. After that Cypress closes the log (state
  `passed`, no status) and drops the answer, so "no answer" is final. This race showed up in CI on WebKit only: a
  demo test that checks a request must wait for it (`cy.wait('@alias')`).
- **Playwright requests** come from the same optional fixture as the console (`context.on('request' | 'response' |
'requestfinished' | 'requestfailed')`), sent to the reporter as the `lumyn-network` attachment. `fetch`/XHR are
  always kept; other resource types only when they fail, and cancelled loads (`ERR_ABORTED`) are ignored.
- **Replay (rrweb 2)**. The recorder has to run inside the page of the application, which is another window than
  the support file's: its UMD build is embedded in the support bundle as a string (the `virtual:rrweb-record`
  import, resolved by an esbuild plugin in `packages/cypress/tsup.config.ts` and typed in `src/virtual.d.ts`),
  evaluated in the page on `window:before:load`, and its global is deleted at once. A page left open by the
  previous test is dropped, unless `testIsolation` is `false`: then the attempt asks for a fresh full snapshot.
  The plugin writes each recording on arrival (`Collector` keeps only the reference) as
  `window.__lumynReplay(id, "<base64 gzip>")`, loaded by a `<script>` tag because `fetch` is blocked on `file://`.
  The player is rrweb's replayer UMD plus its styles, built into `dist/replay-player.js` by
  `packages/lumyn/scripts/copy-template.mjs` and copied next to a report only when it has a recording: the two
  parts appended to it need a `;` between them. rrweb's npm packages don't ship the license text, so
  `third-party-licenses/rrweb.txt` holds it and both builds put it in a header comment. The esbuild plugin and the
  header live in `scripts/rrweb-recorder.mjs`, shared by the Cypress and Playwright tsup configs. Paused at a
  moment, rrweb's replayer shows what happened before it, not at it: `ReplayPlayer` pauses one millisecond later.
  rrweb stamps events with the clock of the page, and `cy.clock()` before `cy.visit()` replaces it (every event at
  0, or at the fake date): `pushReplayEvent` stamps each event with the support window's `Date.now()` instead,
  which `cy.clock()` leaves alone. With a clock, rrweb's mouse moves wait on the page's `setTimeout` until a
  `cy.tick()`, so a test that never ticks records none (clicks and typing are still there).
- **Playwright replay** (`packages/playwright/src/recording.ts`). The fixture adds the recorder with
  `context.addInitScript` (evaluated against a private object, so the page gets no global) and receives each event
  through `context.exposeBinding('__lumynRecord')`. Events are stamped with the worker's clock on arrival, not the
  page's (a test may replace the clock, a browser may run on another machine). The reporter's `replay` option
  reaches the workers through the `LUMYN_PLAYWRIGHT_REPLAY` variable, set in the reporter's constructor. A new tab
  starts as an empty page that is already loaded (`readyState` is not `loading`, the body is empty): the recorder
  is not even evaluated there, and a `MutationObserver` starts it if content is written in (`page.setContent`, a
  script of the test). Don't tell that page by its address: Firefox reports an empty one. `page.setContent` on a
  page being recorded rewrites the document and removes the recorder's listeners (a `MutationObserver` on the
  document survives): the script starts the recorder again when a new root element shows up after a snapshot. One
  page at a time: another tab is recorded only after the first closes. On WebKit rrweb leaves a hidden `rr-block`
  frame in its snapshots, which is harmless.
- Cypress screenshots are attached to the next `test:end` message (the failure screenshot is taken before the
  attempt ends).
- Hook name for each step: `Cypress.state('runnable')` with `type === 'hook'` at the time of `log:added`.
- Playwright 1.65: the step title is short (`Click`); the target (locator/URL) comes in `step.subtitle`. Devices
  (`devices[...]`) use `defaultBrowserType`, not `browserName`.
- **Cypress on WebKit**: Cypress produces no code frame and no source-mapped stack for errors (its own limitation);
  the verifier accepts this through `noCodeFrameBrowsers`.
- Public adapter APIs: Cypress uses `cy.lumyn({...})` (severity, owner, description, issue, tms, links, parameters,
  epic, feature, story), `cy.lumynAttach(...)`, `cy.lumynStep(title, fn)` and `composeOn(on)`; Playwright uses
  `annotation` (same fields; `parameter` as `name=value`), `testInfo.attach`, `test.step` and the
  `@lumyn/playwright/fixture` fixture (the reporter reads its `lumyn-console` attachment). Both accept the
  `environment` option (free-form values shown in the Environment section). Jest and Vitest:
  `lumyn.meta / step / attach` imported from `@lumyn/jest/api` / `@lumyn/vitest/api` (Vitest also
  accepts `annotate`).
- `cy.lumynStep` uses Command Log grouping (`Cypress.log({ groupStart: true })` + `endGroup()`); each command's level
  comes from `groupLevel` in `log:added` and becomes the step's `depth`.
- Failure categories (`categorizeFailure` in the core): Playwright assertion errors always include "waiting for
  locator" in the call log, so that alone doesn't mean the element is missing.
- **Jest**: tests run in workers; the API (`@lumyn/jest/api`) writes JSONL events to a temporary folder (the
  `LUMYN_JEST_RUNTIME_DIR` variable, set in the reporter's constructor) and registers a `beforeEach` that marks the
  start of each attempt. `retryReasons` only exists with `jest.retryTimes(n, { logErrorsBeforeRetry: true })`;
  flaky = passed after more than one run (`invocations`). With TypeScript 6, `ts-jest` needs an explicit `rootDir`.
- **Vitest 5**: the reporter uses `onTestRunEnd` + `TestCase.attempts()/logs()/meta()/annotations()`; the API writes
  to `task.meta.lumyn` through `TestRunner.getCurrentTest()`. The reporter turns on `includeTaskLocation`. Console
  timestamps are whole milliseconds, so attempts in the same millisecond put the console on the last one.
- API steps record start and end as separate events (`step:start` / `step:end`) to keep the real order.
- When merging different frameworks, specs with the same path stay separate and get the framework as `project`.
  The same goes for one framework in several browsers (Cypress on Chrome and Firefox): the spec id has no browser,
  so `loadResults` keeps them apart by the run's browser and uses it as `project`. Machines that split one run in
  the same browser are still merged.
- **History and partial runs**: each test is compared with the last run that included it, and a test is "removed"
  only when its spec file ran again without it (history runs store `specs` and, per test, the index `p`). Never go
  back to comparing only with the previous run: a run of one file would mark the rest of the suite as removed.
- **`git` history storage** (`history-git.ts`): plumbing only, in the project's own repository. A temporary
  `GIT_INDEX_FILE` builds the commit (`read-tree`, `hash-object`, `update-index`, `write-tree`, `commit-tree`), so the
  user's index and working tree are never touched. `fetch` uses `--refmap=` (only FETCH_HEAD) and `--depth=1` only
  when the clone is already shallow (it would turn a full clone shallow). A push still updates
  `refs/remotes/origin/lumyn-history`, like any push. Every git call sets `GIT_TERMINAL_PROMPT=0` so nothing waits
  for a password. Tests use a local bare repository as the remote (`history-git.test.ts`) and clear
  `GITHUB_BASE_REF`, which feeds the base branch.
- Results and history with a `schemaVersion` newer than the core's are skipped with a warning, and a newer history
  file is never rewritten.
- **Report template**: the `__LUMYN_DATA__` placeholder must appear exactly once in the HTML; the UI code must not
  contain that string (it detects data with `startsWith('{')`).

## This machine's environment

- pnpm 11: builds are allowed through `allowBuilds` in `pnpm-workspace.yaml`.
- Workspace package bins (`lumyn`) are only linked if `dist` exists at install time: run `pnpm build` first and, if
  the bin is missing, delete the example's `node_modules` and run `pnpm install` again.
- Hooks from a local plugin block inline `python3 -c` / `node -e`: use a heredoc (`python3 - <<'EOF'`).
- `playwright-webkit` has `allowBuilds: false` (its install script would download WebKit).
- **CI and WebKit**: the Playwright jobs and the Cypress · WebKit job run in the
  `mcr.microsoft.com/playwright:vX-noble` image (browsers and libraries already installed). Installing with `apt` on
  the runner once took 20 minutes on slow mirrors. When updating Playwright, change these together:
  `@playwright/test`, `playwright-webkit` and the image tag in `ci.yml`.
- Vitest resolves workspace packages from source (the `source` condition in `@lumyn/core`'s `exports`).
- Old Playwright versions (tried 1.42 and 1.50) hang on this machine's Node 24 before running any test, so the
  oldest supported Playwright can't be checked locally by swapping the version in the demo.
- `.claude/launch.json` has servers for the demo reports (4173 Cypress, 4174 Playwright, 4175 merged, 4176 Jest,
  4177 Vitest) and the UI in dev mode (5173). The Python server caches files: after regenerating, reload the page
  without cache.

## Commands

```bash
pnpm install && pnpm build
pnpm check               # types + ESLint + Prettier + Markdown + tests
pnpm test:ui             # opens a generated report from disk in three browser engines (after pnpm build)
pnpm bench:report        # report for a synthetic suite of 5,000 tests (sizes, and a file to open)
pnpm bench:overhead      # run time of each demo with and without Lumyn (--extra N adds passing tests)
pnpm readme:images       # retakes docs/images from the Cypress demo (after pnpm build and pnpm demo:cypress)
pnpm demo:cypress        # examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright     # examples/playwright-demo/lumyn-report/index.html
pnpm demo:merged         # examples/merged-report/index.html
pnpm verify:demos
```
