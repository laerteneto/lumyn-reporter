# Development notes

Details that used to live in `CLAUDE.md`: how each part of Lumyn is built, the interface decisions and the
technical pitfalls found on the way. `CLAUDE.md` keeps the rules and points here. Read the section that
matches the area before changing it, and keep it up to date when the code changes.

## Interface details

Refined in Dec 2026 with the Impeccable skill (critique 26/40, then 30/40).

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

## How each feature is built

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

## Technical pitfalls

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
  `environment` option (free-form values shown in the Environment section). WebdriverIO, Jest and Vitest:
  `lumyn.meta / step / attach` imported from `@lumyn/webdriverio/api`, `@lumyn/jest/api` or `@lumyn/vitest/api`
  (Vitest also accepts `annotate`). The WebdriverIO service also takes `screenshotOnFailure` and `replay`.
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
- **WebdriverIO 10** (`packages/webdriverio`): the user adds one entry to `services`. The module's `launcher`
  export runs once (cleans the results in `onPrepare`, generates the report in `onComplete`); its default export
  runs in every worker and pushes `LumynReporter` into `config.reporters` in `beforeSession`, which WebdriverIO
  calls right before it starts the reporters. A service passed as an imported module object (`import * as`) is
  ignored without an error; a name that starts with `@` is imported as it is. WebdriverIO creates one reporter per
  worker (a spec file on one capability): each writes its spec file and its own run file, and with several
  capabilities the browser becomes the `project`. `specFileRetries` runs a failed file again in a new worker, so
  the reporter reads the spec file the first run wrote and joins the attempts (`mergeSpecAttempts`). A spec file
  that cannot be loaded gives the reporter no test and no error, only `runner.failures`. TypeScript specs are
  loaded by Node's own type stripping, so imports between them need the `.ts` extension.
- **WebdriverIO steps** (`collector.ts`, one object per worker: the tests, the service and the reporter share the
  process). The reporter's `onBeforeCommand` only gets protocol calls with element ids, so the steps come from the
  service's `beforeCommand`/`afterCommand`, which also get the commands WebdriverIO runs inside other commands. A
  command is a step when no command that is a step is still running; never count open commands instead, since
  after a navigation WebdriverIO runs a `scriptCallFunction` of its own (for init scripts) that outlives `url`.
  `beforeAssertion`/`afterAssertion` turn an `expect` and all its readings of the page into one step, written as
  the selector, two spaces, the matcher (the form `practices.ts` reads). An `after each` hook runs after the
  result of its test is reported, so the reporter gives an attempt what the collector gathered until the next
  `onTestStart`, `onSuiteStart`, `onSuiteEnd` or `onRunnerEnd`. At `onSuiteStart` it also lets go of that attempt:
  the `before` hook of the new suite runs next, and its steps wait for the first test of the suite. A step still
  `pending` when it is handed over ends as its attempt did (a command cut by the timeout of the test). The `afterTest` hook is awaited before the result,
  which is why the screenshot reaches the failed attempt. The runtime API sends its events with `process.emit`.
- **WebdriverIO console, requests and replay** need WebDriver BiDi (`browser.isBidi`, the default where the
  browser has it): `sessionSubscribe` plus `browser.on('log.entryAdded' | 'network.*')`. Firefox reports `data:`
  fonts as requests. The replay adds two scripts to the tab. `browser.addInitScript` gives the page a function to send data
  back, and nothing else: WebdriverIO names the channel of those messages after the whole text of the script and
  sends that name with every message, so with the recorder (76 KB) in it each event weighed over 100 KB and a test
  took 70 ms longer. The recorder goes in a preload script of its own (`scriptAddPreloadScript`), from a chunk
  loaded only when recording (`recorder-source.ts`). Only the tab the session starts with gets the scripts. The tests of a file share one
  page, so at the start of each attempt the service calls `__lumynSnapshot` in the page (a full snapshot), and
  the reporter drops what came before the first one. `recorderShell` and `Recording` live in the core
  (`recording.ts`) and are shared with the Playwright adapter.
- **WebdriverIO, other cases found by an audit against the Cypress and Playwright adapters (Dec 2026):** a
  failing `before`/`beforeEach` hook makes WebdriverIO fail every test it stopped with the same "Test skipped due
  to failure in hook" text; the reporter fails only the test the hook ran for and reports the others as
  `skipped`, and ends the error with the sentence `skippedByHook` (report `utils.ts`) reads. `browser.mock()`
  is patched when it returns, so the requests a responding mock lists in `calls` are marked `stubbed` (the
  events of the browser cannot tell). A session that cannot start still runs the reporter, with the real error
  in `runner.error`; a worker that crashes does not, so the launcher's `onWorkerEnd` writes the spec file with
  a note. `browser.reloadSession()` keeps the console and the requests but drops the scripts of the page: the
  service's `onReload` adds the recorder again. The code frame comes from the first stack frame inside the
  project (page objects). Mocha gives no line for a test, so `lineOfTitle` looks for it in the text of the file.
  Safari (checked Dec 2026 on Safari 27): it needs "Allow remote automation" turned on (`sudo safaridriver
--enable` on a CI runner), its session has no WebDriver BiDi (`browser.isBidi` is false, so `browser.mock` throws and no event tells of
  the console, the requests or the page), it runs one session at a time (`maxInstances: 1`), has
  no headless mode and does not open `file://` pages ("Failed to open page"), so the demo serves the shop over
  HTTP for it (`LUMYN_DEMO_APP_URL`) and is checked against `lumyn.expected.safari.json`. Without BiDi events, the service asks for the URL of the
  page after the commands that can change it (`MOVES_THE_PAGE`). Safari types and clicks in a real window that
  must keep the focus: on a machine in use, another app taking the focus makes it lose keys and clicks (a
  field left empty, `aa@` for `ana@`), which was reproduced on purpose by activating Finder during a run. Run
  it locally with the machine left alone. Even on the CI runner Safari lost a key once, in the first field of a
  session (`an@` for `ana@`), and the retry passed: `lumyn.expected.safari.json` has `allowExtraFlaky`, which lets
  `verify-report.mjs` accept more flaky tests than listed. A key lost in the last attempt of a test fails it in
  another place than expected, so the Safari job of CI runs the demo and its check up to three times.
- **WebdriverIO without WebDriver BiDi (Safari, `classic.ts`).** The service's `gatherInPage` turns it on when
  `browser.isBidi` is false. `readPage` runs `READ_SCRIPT` with `browser.execute` after each outer command of the
  test (not after `$`), before the commands that leave the page (`LEAVES_THE_PAGE`) and when an attempt ends; a
  page that answers `missing` gets `installScript`, which wraps `console.warn/error`, `fetch` and XHR, listens
  for `error` (in the capture phase, which also tells of scripts and images that fail to load) and `unhandledrejection`, and starts rrweb's recorder with the page's own buffer as its binding.
  WebdriverIO waits for `beforeCommand`/`afterCommand` and reports no command run inside them, so these calls
  are never steps; from the test hooks the collector is muted instead. Times come from the clock of the page,
  moved to the clock of the worker by the difference at the moment of reading. A request with no end yet stays
  in the page. The video there is a `FrameRecorder` fed with the last picture `readPage` took (PNG, so
  `encoderArgs` takes the codec): one picture per command, repeated five times a second. Limits, also in the
  README: what a page logs while it loads, before the script, is missed (its requests of that time are read from
  `performance.getEntriesByType('resource')`, with no method). Cost measured in Dec 2026: about 1 ms
  per command (300 `getText` on Chrome with `'wdio:enforceWebDriverClassic': true`: 1.31 s with the adapter, 1.01 s
  without, the same with the replay on or off).
- **WebdriverIO, cases found by a suite written to be hard on the adapter (Dec 2026, `webdriverio-suite` in
  `lumyn-ci-examples`).** WebdriverIO 10 removed `switchWindow` and `switchFrame` from WebDriver BiDi sessions:
  a tab or a frame is a browsing context (`browser.url()` returns one, `browser.browsingContexts()`,
  `context.frame()`), and nothing tells the service which one a command is for. The calls a command makes to the
  browser do: their first argument has `context` or `target.context`, so `commandContext` gives the step (and the
  ones after it) the URL of that tab, and `contextClosed` drops a closed tab (`browsingContext.contextDestroyed`).
  `TAB_COMMANDS` is still there for sessions without BiDi. The status of a request is taken at
  `network.responseStarted`: Chrome sends no `responseCompleted` for a page that leaves right after it read the
  status, which is what a test that ends on that assertion does. `mock.restore()` and `mock.clear()` empty
  `mock.calls`, so the requests it answered are marked before they run; `restore` is not a browser command, and
  its `networkRemoveIntercept` is shown as the step `restore`. `afterTest` gets `skipped: true` for a test that
  called `this.skip()`, which is not a failure to take a picture of.
- **WebdriverIO, cases found by the final audit (Dec 2026).** Mocha titles a hook `"before each" hook`, then
  `: name` when it has one, then `for "test"` or, for a `before` hook of a suite with no test of its own,
  `in "suite"`: `hookStop` reads all of them (piece by piece, not with one regular expression: CodeQL flagged that one as slow on long titles), and a hook that names no test fails the first test it stopped
  (`hookOwners`). Two tests of a suite with the same title get ids with a suffix (`ended`), like the rows of a
  scenario outline. A test that calls `this.skip()` after it started (`started`) gets a `pending` attempt with
  its steps, or they would land on the test before it. A worker can run several files as one
  (`specs: [['a', 'b']]`): suites and tests carry `file`, `useFile` follows it, and `onRunnerEnd` writes one
  spec per file. Cucumber reports a failing `Before`/`After` only as `hook:end` with an error, never as a failed
  step: `onHookEnd` fails the scenario. The video of a test WebdriverIO retried by itself goes, like its replay,
  to the attempt that failed. The service takes one failure picture per attempt (`pictured`): a failing hook
  and the end of its scenario both ask for one.
- **WebdriverIO frameworks.** Jasmine sends the same events as Mocha (it repeats the name of the error in the
  message, which `parseWdioError` drops). Cucumber reports a scenario as a suite (`suite.type === 'scenario'`)
  and each Gherkin step as a test, with `onSuiteRetry` when `cucumberOpts.retry` runs the scenario again: the
  reporter makes the scenario the test and turns the step events into group steps of the collector. Cucumber
  has no `beforeTest`/`afterTest`, so the service starts and ends an attempt in `beforeScenario` and
  `afterScenario`. It also cuts the message of a failed step to its first line; the stack still starts with
  the whole text. WebdriverIO's own per-test retries (`it(name, fn, retries)`, with the timeout before it in
  Jasmine) run inside the test and send no reporter event: the service reads the count from `afterTest`
  (`result.retries.attempts`) and the reporter adds one failed attempt per retry, with a note in place of the
  error. A failed `expect` does not trigger that retry under Jasmine (the matcher records the failure instead of
  throwing), an error that is thrown does.
- **WebdriverIO video**: `browsingContext.startScreencast` of WebDriver BiDi, one file per attempt in a folder
  of the worker, stopped in `afterTest` (before the result) and kept or dropped by the reporter. Firefox 162
  records; Chrome and Edge 159 answer "not implemented", and the service falls back to `video.ts`: a picture of
  the tab five times a second (`browsingContextCaptureScreenshot`, about 40 ms each), piped to `ffmpeg` as JPEG
  and written as VP8 WebM. Those pictures run at the same time as the commands of the test, where `muted` cannot
  be used, so their command name is in `collector.silent`. No ffmpeg and no screencast: one warning, no video. Chrome never answers a picture asked for while the page navigates: each picture has a time limit (`CAPTURE_TIMEOUT_MS`) and `stop()` does not wait for one, or the end of the test would hang until its timeout. The demo records videos with `LUMYN_DEMO_VIDEO=1`, and `verify-report.mjs` then checks one per failed attempt (CI does it on the three browsers, installing ffmpeg for Chrome and Edge with `apt`; the apt mirrors of the runners hang now and then, so each apt command has a time limit, and a job that gets no ffmpeg in time runs the demo without the videos and says so in a warning). Steps of WebdriverIO carry `timeoutMs` (the `wait` of the assertion, the `timeout` of a wait, or
  `waitforTimeout`), which the `near-timeout` rule uses instead of a fixed value.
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
- **Published types** (`scripts/check-published-types.mjs`, run at the end of `pnpm build`). `@lumyn/schema` is
  private, so its types have to be inlined into `@lumyn/core`'s `index.d.ts`. tsup only finds a package named in
  `dts.resolve` through the `types` entry of its `package.json` (it ignores `exports`), and only follows the
  relative imports that `dts.resolve` matches too. Until 0.14.2 neither was in place, the type file imported
  `@lumyn/schema` and every Lumyn type was `any` in a user's project (an error with `skipLibCheck` off). The
  `types` entry is `packages/schema/types.ts`, a file that only re-exports `src/index.ts`: tsup reaches the entry
  through the `node_modules` link and the other files by their real path, so with `src/index.ts` as the entry
  each type was declared twice. The check fails the build when a type file of a published package imports
  something that is not a Node built-in, a file of the package or one of its dependencies. The demos never see
  this, since they run from the source.
- **Playwright annotations.** The annotations of a test and the ones of its results overlap: newer versions of
  Playwright repeat in each result what was declared with the test, so the reporter counts each one once
  (`uniqueAnnotations`). Without it every parameter showed up twice.
- **Releasing a new package (learned with `@lumyn/webdriverio`, Dec 2026).** The order that works: merge the
  package; let the release that carries it go out for the packages already in `release.yml` (the new one may
  depend on a core that is only in that release); publish the first version of the new package by hand, from
  `main` at the release commit (`pnpm --dir packages/<name> pack`, then `npm publish <tarball> --access public`);
  add its trusted publisher on npmjs.com (repository `laerteneto/lumyn-reporter`, workflow `release.yml`, "Allow
  npm publish" ticked, since the workflow runs `npm publish`); add the package to the pack loop of `release.yml`;
  and release once more. npm keeps a new trusted publisher as "Pending validation" and wants one publish through
  it within two days, so that last release cannot wait for a real fix: the pull request that adds the package to
  the loop has to be a `fix:`. Between the release and the publish by hand the released README names a package
  that is not on npm yet, so do the two one after the other.
- **Squash merges and the commit title.** For a pull request with a single commit GitHub writes the squash commit
  from that commit's message, not from the title of the pull request: renaming the pull request changes nothing.
  Pass the title when merging (`gh pr merge <n> --squash --subject "<title>" --body ""`). A `fix:` pull request
  whose commit said `ci:` landed as `ci:` this way, and release-please opened no release.
- **A README on npm only changes with a new version.** npm shows the README packed inside each published
  version, and release-please makes no release out of `docs:` commits. To publish a README fix without waiting
  for a `fix:` or `feat:`, land a commit whose body has the footer `Release-As: <version>`: release-please then
  opens that release. With a squash merge, the footer has to be in the body given to the merge
  (`gh pr merge <n> --squash --subject "<title>" --body "Release-As: <version>"`). Done for 0.14.2, after the
  note "not published yet" went out in the README of `@lumyn/webdriverio` 0.14.0 and 0.14.1, and for 0.14.4, so
  that each adapter README on npm shows the image of its own framework.
