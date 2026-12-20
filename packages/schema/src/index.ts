/**
 * Lumyn results schema.
 *
 * The schema is framework-agnostic on purpose: every adapter (@lumyn/cypress,
 * @lumyn/playwright, …) emits the same files and `@lumyn/core` turns
 * them into the same report.
 *
 * Files on disk (inside the results directory):
 *   - `spec-<hash>.json`  → {@link LumynSpecResult}, one per spec file executed
 *   - `run-<id>.json`     → {@link LumynRunInfo}, one per test run (parallel CI machines write one each)
 *   - `attachments/`      → screenshots, videos and other binary files
 */

export const SCHEMA_VERSION = 1 as const;

/** Final status of a test. `skipped` = not executed because of a hook failure; `pending` = `it.skip`/no body. */
export type LumynStatus = 'passed' | 'failed' | 'skipped' | 'pending';

export interface LumynAttachment {
  name: string;
  /** Path relative to the results/report directory (always forward slashes). */
  path: string;
  contentType: string;
  /** Epoch millis. */
  takenAt?: number;
  width?: number;
  height?: number;
}

export interface LumynCodeFrame {
  /** Source lines surrounding the failure, as rendered by the framework. */
  frame: string;
  file: string;
  line: number;
  column: number;
  language?: string;
}

export interface LumynError {
  name: string;
  message: string;
  stack?: string;
  codeFrame?: LumynCodeFrame;
}

export type LumynStepState = 'passed' | 'failed' | 'pending' | 'warned';

/** A single command/assertion from the test (Cypress Command Log entry). */
export interface LumynStep {
  id: string;
  name: string;
  message: string;
  state: LumynStepState;
  /** `parent` commands start a chain; `child` commands (assertions, `.click()`…) belong to the previous parent. */
  kind: 'parent' | 'child' | 'system';
  /** Nesting level inside groups/custom steps (`cy.lumynStep`, `cy.within`, Playwright `test.step`). 0 = top level. */
  depth?: number;
  /** Hook that produced the step, e.g. `before each`. Absent when the step comes from the test body. */
  hook?: string;
  startedAt: number;
  durationMs?: number;
  /** URL of the application when the step ran. */
  url?: string;
  /** How long the step was allowed to wait, in ms, when the adapter knows it (the timeout it ran with). */
  timeoutMs?: number;
  error?: string;
}

/**
 * A request the application made during an attempt. Only the method, the URL, the status and the times are kept:
 * no headers and no bodies, so the report carries no tokens or personal data from them.
 */
export interface LumynRequest {
  method: string;
  url: string;
  /** `fetch`, `xhr`, or the resource type the browser reports (`document`, `script`, `image`…). */
  type?: string;
  /** HTTP status. Absent when the request got no answer before the attempt ended. */
  status?: number;
  /** Epoch millis. */
  startedAt: number;
  durationMs?: number;
  /** Why the request got no answer: connection refused, aborted… */
  error?: string;
  /** Answered by the test itself (a `cy.intercept` stub, a WebdriverIO mock that responds), not by a server. */
  stubbed?: boolean;
}

/**
 * A recording of the page during an attempt (rrweb events), played back inside the report. The events live in a
 * script file next to the report, because a browser refuses to `fetch` local files when the report is opened from
 * disk.
 */
export interface LumynReplay {
  /** Id the script file registers its recording under. */
  id: string;
  /** Path of the script file, relative to the results/report directory (always forward slashes). */
  path: string;
  /** Epoch millis of the first event. */
  startedAt: number;
  durationMs: number;
  /** Number of recorded events. */
  events: number;
  /** The recording reached the size limit and stops before the end of the attempt. */
  truncated?: boolean;
}

export interface LumynConsoleEntry {
  level: 'error' | 'warn' | 'info' | 'log';
  /** `app` = console of the application under test; `exception` = uncaught exception thrown by the app. */
  source: 'app' | 'exception';
  message: string;
  timestamp: number;
  stack?: string;
}

/**
 * Why an attempt failed, detected from the error by the `lumyn` core:
 * - `assertion`: an expectation did not match (likely a product bug or an outdated test)
 * - `element`: an element was not found / not visible / not actionable
 * - `timeout`: the test or an operation ran out of time
 * - `app-error`: the application threw an uncaught exception
 * - `network`: a request failed or the server answered with an error
 * - `other`: anything else
 */
export type LumynFailureCategory = 'assertion' | 'element' | 'timeout' | 'app-error' | 'network' | 'other';

export type LumynSeverity = 'blocker' | 'critical' | 'normal' | 'minor' | 'trivial';

/** A value the test ran with (data-driven tests): `{ name: 'user', value: 'admin' }`. */
export interface LumynParameter {
  name: string;
  value: string;
}

export interface LumynLink {
  /** `issue` (bug tracker), `tms` (test case management) or any other link. */
  type: 'issue' | 'tms' | 'link';
  url: string;
  name?: string;
}

export interface LumynAttempt {
  index: number;
  status: LumynStatus;
  startedAt: number;
  durationMs: number;
  error?: LumynError;
  steps: LumynStep[];
  /** Console of the application under test. Absent when the adapter cannot capture it. */
  console?: LumynConsoleEntry[];
  /**
   * Requests of the application: `fetch` and XHR calls, plus any other request that failed. Absent when the adapter
   * cannot capture them.
   */
  requests?: LumynRequest[];
  screenshots: LumynAttachment[];
  /** Recording of the page, when the adapter made one and kept it (by default, only for failed attempts). */
  replay?: LumynReplay;
  /** Other files produced by the attempt: videos, traces, logs… */
  attachments?: LumynAttachment[];
  /** Filled by the `lumyn` core when the attempt has an error. */
  category?: LumynFailureCategory;
}

export interface LumynTest {
  /** Stable id derived from spec path + title path (same test → same id across runs). */
  id: string;
  title: string;
  titlePath: string[];
  fullTitle: string;
  status: LumynStatus;
  /** Failed at least once, then passed on a retry. */
  flaky: boolean;
  durationMs: number;
  tags: string[];
  attempts: LumynAttempt[];
  /** Source code of the test body, when available. */
  body?: string;
  severity?: LumynSeverity;
  owner?: string;
  /** Free text (Markdown not rendered yet) describing what the test checks. */
  description?: string;
  links?: LumynLink[];
  parameters?: LumynParameter[];
  /** Behavior hierarchy (like Allure's "Behaviors"): epic › feature › story. */
  epic?: string;
  feature?: string;
  story?: string;
  location?: { file: string; line?: number; column?: number };
  /**
   * Filled by the `lumyn` core for tests with a failed attempt: the likely cause of the failure and a suggested fix,
   * from fixed rules (no AI). The cause found in the error comes first, then what the failure groups, the other
   * browsers and the history add.
   */
  analysis?: LumynFailureHint[];
  /**
   * Filled by the `lumyn` core from the steps of any test, passed or failed: habits that make tests slow or flaky
   * (fixed waits, brittle selectors, steps that passed close to the timeout). Fixed rules, no AI.
   */
  practices?: LumynPractice[];
  /**
   * Filled by the `lumyn` core when an entry of the quarantine file matches the test. While the quarantine is active
   * the test still runs and is shown, but it does not count in the health score or the traffic light.
   */
  quarantine?: LumynQuarantine;
}

/** What kind of problem keeps a test in quarantine. */
export type LumynQuarantineKind = 'product' | 'test' | 'environment';

/**
 * One entry of the quarantine file (`lumyn.quarantine.json`, under `tests`): a test whose failures are known and
 * should not block a release for now. The test is found by its spec file and its full title.
 */
export interface LumynQuarantineEntry {
  /** Spec file, as the report shows it (relative to the project, with `/`). */
  file: string;
  /** Full title of the test: the suites and the test name joined by " › ". */
  test: string;
  /** Why the test is in quarantine. */
  reason?: string;
  /** A bug of the product, a problem of the test itself, or the environment. */
  kind?: LumynQuarantineKind;
  /** Link to the issue that tracks it. */
  issue?: string;
  /** Last day of the quarantine, as `YYYY-MM-DD`. After it the test counts again. Without it, there is no end. */
  until?: string;
}

/** The quarantine of a test, as stored in the report. */
export interface LumynQuarantine extends Pick<LumynQuarantineEntry, 'reason' | 'kind' | 'issue' | 'until'> {
  /** The `until` date has passed: the test counts again, and the report says the quarantine is over. */
  expired?: true;
}

/** True when the test is in quarantine and the quarantine has not expired: it does not count in the score. */
export function inQuarantine(test: Pick<LumynTest, 'quarantine'>): boolean {
  return !!test.quarantine && !test.quarantine.expired;
}

/** The entry to paste under `tests` in the quarantine file for this test (the report's copy button). */
export function quarantineEntry(test: Pick<LumynTest, 'fullTitle'>, file: string): LumynQuarantineEntry {
  return { file, test: test.fullTitle, reason: '', kind: 'test', issue: '' };
}

/** A rule of the bad practice detector. */
export type LumynPracticeRule = 'fixed-wait' | 'brittle-selector' | 'near-timeout';

/** Why a selector is brittle: it depends on position, on XPath, on generated class names or on a long DOM path. */
export type LumynSelectorIssue = 'position' | 'xpath' | 'generated' | 'structure';

/**
 * One finding of the bad practice detector. Findings of the same rule and evidence in one test are counted once,
 * with `count`. The texts live in {@link practiceText} (and in the report UI, translated).
 */
export interface LumynPractice {
  rule: LumynPracticeRule;
  /** What the rule saw: the selector, the waiting step… */
  evidence?: string;
  /** How many steps of the test showed it (all attempts). */
  count: number;
  /** `brittle-selector`: what makes it brittle. */
  issue?: LumynSelectorIssue;
  /** `fixed-wait`: the wait in ms. `near-timeout`: the longest time the step took, in ms. */
  durationMs?: number;
  /** `near-timeout`: the default timeout the step was compared with, in ms. */
  timeoutMs?: number;
}

/**
 * A rule of the failure pre-analysis. The first group looks at the failed attempt (error, steps, console, requests);
 * only the first of them that matches is used. The second group adds context from the rest of the report.
 */
export type LumynHintRule =
  | 'app-exception'
  | 'server-error'
  | 'unauthorized'
  | 'request-failed'
  | 'element-covered'
  | 'element-multiple'
  | 'element-detached'
  | 'element-disabled'
  | 'element-hidden'
  | 'console-error'
  | 'element-after-navigation'
  | 'element-missing'
  | 'navigation-timeout'
  | 'test-timeout'
  | 'empty-value'
  | 'wrong-value'
  | 'runtime-error'
  | 'timeout'
  | 'same-error'
  | 'browser-only'
  | 'failing-since'
  | 'never-passed'
  | 'unstable';

/** One finding of the failure pre-analysis. The texts live in {@link hintText} (and in the report UI, translated). */
export interface LumynFailureHint {
  rule: LumynHintRule;
  /** What the rule saw, for the reader to check: a console error, a request, a selector, expected and received… */
  evidence?: string;
  /** Tests with the same error, runs in a row, or the flaky score in percent, depending on the rule. */
  count?: number;
  /** `browser-only`: where the test failed and where it passed in this run. */
  failedIn?: string[];
  passedIn?: string[];
  /** `failing-since`: commit and start time of the first run of the failures in a row. */
  commit?: string;
  since?: number;
  /** `unstable`: the test passed on a retry in this run. */
  retried?: boolean;
  /**
   * `never-passed`: why removing the test is the wrong advice. `quarantine`: the test is already in quarantine, a
   * known problem with its own reason. `app`: the cause found in the error is in the application (an uncaught
   * exception, a server error), so the test is doing its job. `severity`: a blocker or critical test.
   */
  keep?: 'quarantine' | 'app' | 'severity';
}

/** Metadata an adapter can attach to a test (from annotations, commands, labels…). */
export type LumynTestMeta = Pick<
  LumynTest,
  'severity' | 'owner' | 'description' | 'links' | 'parameters' | 'epic' | 'feature' | 'story'
>;

export interface LumynSpecResult {
  schemaVersion: typeof SCHEMA_VERSION;
  /** Stable id derived from the relative path. */
  id: string;
  runId: string;
  relativePath: string;
  name: string;
  /** Project / browser configuration the spec ran with (e.g. Playwright project `chromium`). */
  project?: string;
  startedAt: number;
  durationMs: number;
  tests: LumynTest[];
  video?: LumynAttachment;
  /** Error that prevented the spec from running (syntax error, failing import…). */
  error?: string;
}

export interface LumynEnvironment {
  framework: { name: string; version?: string };
  browser?: { name: string; version?: string };
  os?: { name: string; version?: string };
  node?: string;
  baseUrl?: string;
  ci?: { provider?: string; buildUrl?: string; branch?: string; commit?: string };
  /** Free key/values chosen by the team (app version, test server, data set…), like Allure's environment. */
  custom?: Record<string, string>;
}

export interface LumynRunInfo {
  schemaVersion: typeof SCHEMA_VERSION;
  runId: string;
  /** Report title chosen in the adapter options; reused when regenerating with the CLI. */
  title?: string;
  startedAt: number;
  finishedAt: number;
  environment: LumynEnvironment;
}

export interface LumynStats {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  pending: number;
  flaky: number;
  /** Sum of test durations, in ms. */
  durationMs: number;
  /** Wall-clock duration of the run(s), in ms. */
  wallClockMs: number;
  /** passed / (passed + failed), 0 to 100. Skipped and pending tests are excluded. */
  passRate: number;
  /** Failed tests in quarantine: they are part of `failed`, and they don't count in the score. Absent when zero. */
  quarantined?: number;
}

/** Result of one test in one past run (compact: history files keep many runs). */
export interface LumynHistoryResult {
  /** Final status. */
  s: LumynStatus;
  /** Duration in ms. */
  d: number;
  /** Passed only after a retry. */
  f?: true;
  /** Failure category of the last failed attempt. */
  c?: LumynFailureCategory;
  /** Spec file of the test: an index into the run's `specs`. */
  p?: number;
  /**
   * Short error message of the last failed attempt (failed tests, and flaky tests before they passed). It lets the
   * report show what went wrong in past runs without opening their reports.
   */
  e?: string;
  /**
   * Key of that error: the same in two runs when the kind of failure and the message are the same once numbers and
   * ids are ignored. The failing line is left out on purpose, because it moves whenever the file is edited.
   */
  k?: string;
}

/** One past run, as kept in the history file. */
export interface LumynHistoryRun {
  /** Id of the run (several merged runs get a combined id). */
  id: string;
  startedAt: number;
  durationMs: number;
  stats: Pick<LumynStats, 'total' | 'passed' | 'failed' | 'flaky' | 'skipped' | 'pending' | 'passRate'>;
  branch?: string;
  commit?: string;
  buildUrl?: string;
  /**
   * Ids of the spec files that ran. A run can cover part of the suite (one file, one shard), so this tells a test
   * that was deleted from a test that was simply not part of the run.
   */
  specs?: string[];
  /** Results by test id. */
  tests: Record<string, LumynHistoryResult>;
}

/** Contents of `history.json`: the most recent runs, oldest first. */
export interface LumynHistory {
  schemaVersion: typeof SCHEMA_VERSION;
  runs: LumynHistoryRun[];
}

/** How a test behaved over the recent runs (current run included). */
export interface LumynTestHistory {
  /** Oldest first, current run last. `undefined` when the test did not exist in that run. */
  results: Array<LumynHistoryResult | null>;
  /**
   * Share of runs (0 to 1) in which the test was unstable: passed only after a retry, or its result flipped back
   * (passed → failed → passed). A single change (a bug introduced or fixed) does not count.
   */
  flakyScore: number;
  /** Compared with the last run that included the test. `new-test`: no previous run had it. */
  change?: LumynTestChange;
  /** Median duration in previous runs, when the test is now much slower. */
  slowerThan?: number;
}

/** History section of the report: trend of the runs and per-test history. */
export interface LumynReportHistory {
  /** Previous runs + current run (last), without per-test details. */
  runs: Array<Omit<LumynHistoryRun, 'tests' | 'specs'>>;
  tests: Record<string, LumynTestHistory>;
  /** Tests that are gone from a spec file that ran again: they were in the last run of that file, not in this one. */
  removed: Array<{ id: string }>;
  /**
   * The same, compared with an older run (the report lets people pick the run to compare with), by run id. Only runs
   * with removed tests are listed, and the last past run is left out: that is `removed`.
   */
  removedSince?: Record<string, Array<{ id: string }>>;
}

/** How a test changed compared with a past run. */
export type LumynTestChange = 'new-failure' | 'fixed' | 'still-failing' | 'new-test';

/**
 * How a test changed compared with a past run. `results` is {@link LumynTestHistory.results} (current run last) and
 * `baseline` the index of the past run to compare with. The test is compared with the last run up to that one that
 * included it, so a run of part of the suite does not make the other tests look new. Shared by the core and the
 * report, so both give the same answer.
 */
export function testChange(results: Array<LumynHistoryResult | null>, baseline: number): LumynTestChange | undefined {
  const result = results[results.length - 1];
  if (!result) return undefined;
  let before: LumynHistoryResult | null = null;
  for (let i = Math.min(baseline, results.length - 2); i >= 0 && !before; i--) before = results[i];
  if (!before) return 'new-test';
  if (result.s === 'failed') {
    if (before.s === 'failed') return 'still-failing';
    return before.s === 'passed' ? 'new-failure' : undefined;
  }
  return result.s === 'passed' && before.s === 'failed' ? 'fixed' : undefined;
}

/** Failed tests that share a cause: same kind of failure, same message template, same failing line. */
export interface LumynFailureGroup {
  id: string;
  category?: LumynFailureCategory;
  /** Error name and the first two lines of the message of the first test in the group. */
  name: string;
  message: string;
  /** `file:line` where the tests failed, when known. */
  location?: string;
  /** Ids of the tests in the group. */
  tests: string[];
}

/** Traffic light of the run: ready for release, release with care, not ready. */
export type LumynGateStatus = 'green' | 'yellow' | 'red';

/** Rules of the traffic light (the `gates` option). Every field is optional. */
export interface LumynGateOptions {
  /** Lowest health score for green. Default 95. */
  greenScore?: number;
  /** Lowest health score for yellow: below it the run is red. Default 80. */
  yellowScore?: number;
  /** A failed test with one of these severities makes the run red. Default `['blocker', 'critical']`. */
  blockingSeverities?: LumynSeverity[];
}

/** One rule that kept the run from green. */
export type LumynGateReason =
  | { rule: 'blocking-failures'; status: 'red'; tests: string[] }
  | { rule: 'spec-errors'; status: 'red'; specs: string[] }
  | { rule: 'score'; status: 'red' | 'yellow'; score: number; min: number }
  | { rule: 'failures'; status: 'yellow'; count: number }
  | { rule: 'no-tests'; status: 'yellow' };

/** Health score and traffic light of the run (the Executive View). */
export interface LumynQuality {
  /**
   * 0 to 100, rounded down: the pass rate where each severity counts twice as much as the one below it (trivial 0.25,
   * minor 0.5, normal 1, critical 2, blocker 4) and a flaky test counts half. Absent when no test ran.
   */
  score?: number;
  /** Absent when the gates are turned off (`gates: false`). */
  status?: LumynGateStatus;
  /** Why the run is not green, red reasons first. */
  reasons: LumynGateReason[];
  /** The rules that were applied, defaults included. */
  gates?: Required<LumynGateOptions>;
}

/** Aggregated model consumed by the report UI. */
export interface LumynReport {
  schemaVersion: typeof SCHEMA_VERSION;
  generator: { name: string; version: string };
  title: string;
  generatedAt: number;
  startedAt: number;
  finishedAt: number;
  environment: LumynEnvironment;
  stats: LumynStats;
  specs: Array<LumynSpecResult & { stats: LumynStats }>;
  /** Present when history is enabled and at least one previous run exists. */
  history?: LumynReportHistory;
  /** Groups of failed tests with the same cause (only groups of two or more). */
  failureGroups?: LumynFailureGroup[];
  /** Health score and traffic light. */
  quality?: LumynQuality;
  /** Present when a quarantine file was read. */
  quarantine?: {
    /** Entries whose spec file ran without a test of that title: renamed or deleted tests, or a typo. */
    unmatched: Array<Pick<LumynQuarantineEntry, 'file' | 'test'>>;
  };
}

export type ErrorTrend = 'new' | 'same' | 'different';

/**
 * How the failure of one run relates to the previous time the test ran: a new error (it passed before), the same error
 * again, or a different one. Unknown when there is no earlier run or the history has no error keys.
 */
export function errorTrend(results: Array<LumynHistoryResult | null>, index: number): ErrorTrend | undefined {
  const result = results[index];
  if (result?.s !== 'failed') return undefined;
  for (let i = index - 1; i >= 0; i--) {
    const before = results[i];
    if (before?.s === 'passed') return 'new';
    if (before?.s === 'failed') {
      if (!result.k || !before.k) return undefined;
      return result.k === before.k ? 'same' : 'different';
    }
  }
  return undefined;
}

export * from './analysis';
export * from './failures';
export * from './practices';
