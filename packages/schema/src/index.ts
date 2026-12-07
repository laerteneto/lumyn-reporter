/**
 * Lumyn results schema.
 *
 * The schema is framework-agnostic on purpose: every adapter (cypress-lumyn-reporter,
 * playwright-lumyn-reporter, …) emits the same files and the `lumyn` package turns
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
  error?: string;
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
  screenshots: LumynAttachment[];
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
  /** passed / (passed + failed), 0–100. Skipped and pending tests are excluded. */
  passRate: number;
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
}
