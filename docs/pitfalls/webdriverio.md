# Pitfalls: WebdriverIO

Read this before changing the WebdriverIO adapter (`packages/webdriverio`). Add new pitfalls of this area here.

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
