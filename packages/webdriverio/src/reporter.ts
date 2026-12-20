import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import WDIOReporter, { type HookStats, type RunnerStats, type SuiteStats, type TestStats } from '@wdio/reporter';
import {
  SCHEMA_VERSION,
  ResultsWriter,
  codeFrameFromSource,
  collectRuntimeEvents,
  detectCi,
  extractTags,
  locationInStack,
  stableId,
  stripAnsi,
  toPosix,
  type LumynAttempt,
  type LumynError,
  type LumynReplay,
  type Recording,
  type LumynRuntimeEvent,
  type LumynSpecResult,
  type LumynStatus,
  type LumynTest,
} from '@lumyn/core';
import { collector } from './collector';

export interface LumynReporterOptions {
  /** Where raw results are written. Relative paths start at `rootDir`. Default: `lumyn-results`. */
  resultsDir?: string;
  /** The folder of the WebdriverIO config file. Default: the current folder. */
  rootDir?: string;
  /** Title shown in the report. */
  reportTitle?: string;
  /** Extra environment information shown in the report, e.g. `{ 'App version': '2.4.1' }`. */
  environment?: Record<string, string>;
  /** Name that keeps the results of one capability apart when the run has several (set by the service). */
  project?: string;
  /** Which attempts keep the recording of the page: the failed ones (default), all, or none. */
  replay?: 'on-failure' | 'always' | false;
}

const MAX_TEXT = 10_000;
const truncate = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** WebdriverIO's names for browsers, in the names the other adapters use. */
export function browserName(name: unknown): string | undefined {
  if (typeof name !== 'string' || !name) return undefined;
  const lower = name.toLowerCase();
  if (lower === 'microsoftedge' || lower === 'msedge') return 'edge';
  return lower;
}

/**
 * The version of WebdriverIO, read from `@wdio/reporter`: a dependency of this package that WebdriverIO releases
 * with the same version as the rest. Its `package.json` is not exported, so the file is found next to its entry.
 */
function frameworkVersion(): string | undefined {
  try {
    let dir = dirname(fileURLToPath(import.meta.resolve('@wdio/reporter')));
    for (let depth = 0; depth < 5; depth++) {
      const file = join(dir, 'package.json');
      if (existsSync(file)) {
        const manifest = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string };
        if (manifest.name === '@wdio/reporter') return manifest.version;
      }
      dir = dirname(dir);
    }
  } catch {
    // Not resolvable here: the report just shows no version.
  }
  return undefined;
}

/** Turns the error of a WebdriverIO test into a Lumyn error with a code frame from the spec file. */
export function parseWdioError(error: unknown, specPath: string, rootDir: string): LumynError {
  const raw = (error ?? {}) as { name?: string; message?: string; stack?: string };
  const message = stripAnsi(String(raw.message ?? error ?? '')).trim();
  const stack = raw.stack ? stripAnsi(raw.stack) : undefined;
  const location = locationInStack(stack, specPath);
  return {
    name: raw.name || 'Error',
    message: truncate(message),
    stack: stack ? truncate(stack) : undefined,
    codeFrame: location ? codeFrameFromSource(specPath, location.line, location.column, { rootDir }) : undefined,
  };
}

/** What WebdriverIO puts in the error of the tests a failing hook stopped. */
const HOOK_STOP = /^Test skipped due to failure in hook ""((?:before|after) (?:each|all))" hook for "([\s\S]*?)"": /;

/**
 * A failing `before` or `beforeEach` hook: WebdriverIO fails every test the hook stopped, all with the same text.
 * This tells the test the hook ran for from the ones that never started, and gives the cause without that text.
 */
export function hookStop(error: unknown): { hook: string; test: string; cause: string } | undefined {
  const message = String((error as { message?: unknown } | undefined)?.message ?? '');
  const match = HOOK_STOP.exec(message);
  return match ? { hook: match[1], test: match[2], cause: message.slice(match[0].length) } : undefined;
}

/** The sentence that says an error came from a hook. The report reads the hook from it (and so from Cypress's). */
const duringHook = (hook: string) =>
  `Because this error occurred during ${hook.startsWith('a') ? 'an' : 'a'} \`${hook}\` hook, the remaining tests of the suite were skipped.`;

/** The line where a test is declared: the first line of the file that has its title between quotes. */
export function lineOfTitle(source: string, title: string): number | undefined {
  if (!title) return undefined;
  const quoted = ["'", '"', '`'].map((quote) => `${quote}${title}${quote}`);
  const index = source.split('\n').findIndex((line) => quoted.some((text) => line.includes(text)));
  return index === -1 ? undefined : index + 1;
}

/** Numbers the attempts in place: the reporter still adds to the last one after the test is recorded. */
function reindex(attempts: LumynAttempt[]): LumynAttempt[] {
  attempts.forEach((attempt, index) => (attempt.index = index));
  return attempts;
}

/** Used on a stack, whose first line repeats the message after the name of the error. */
const HOOK_STOP_IN_STACK =
  /^((?:[\w$.]+: )?)Test skipped due to failure in hook ""(?:before|after) (?:each|all)" hook for "[\s\S]*?"": /;

/** `baseUrl` of the WebdriverIO config, when the project sets one. */
function baseUrlOf(runner: RunnerStats): string | undefined {
  const value = (runner.config as { baseUrl?: unknown } | undefined)?.baseUrl;
  return typeof value === 'string' && value ? value : undefined;
}

/**
 * With `specFileRetries`, WebdriverIO runs a failed spec file again in a new worker, every test included. This
 * joins the new results with the ones of the earlier run of the file: a test that had failed keeps those attempts
 * (so one that passes now is flaky), and a test that had passed keeps only its latest result.
 */
export function mergeSpecAttempts(previous: LumynSpecResult, current: LumynSpecResult): LumynSpecResult {
  const before = new Map(previous.tests.map((test) => [test.id, test]));
  const tests = current.tests.map((test): LumynTest => {
    const earlier = before.get(test.id);
    before.delete(test.id);
    if (!earlier || earlier.status !== 'failed') return test;
    const attempts = reindex([...earlier.attempts, ...test.attempts]);
    return {
      ...test,
      attempts,
      flaky: test.status === 'passed' && attempts.length > 1,
      durationMs: attempts.reduce((sum, attempt) => sum + attempt.durationMs, 0),
    };
  });
  const startedAt = Math.min(previous.startedAt, current.startedAt);
  return {
    ...current,
    startedAt,
    durationMs: current.startedAt + current.durationMs - startedAt,
    // A test the new run did not reach (the file broke before it) keeps what the earlier run said.
    tests: [...tests, ...before.values()],
  };
}

/**
 * Collects the results of one spec file. WebdriverIO creates one reporter per worker (a spec file on one
 * capability), so each instance writes one spec file and its own run file; the report merges them.
 */
export class LumynReporter extends WDIOReporter {
  private readonly settings: LumynReporterOptions;
  private readonly rootDir: string;
  private readonly writer: ResultsWriter;
  private readonly runId = randomUUID();
  private readonly suitePath: string[] = [];
  private readonly results = new Map<string, LumynTest>();
  /** Failed attempts of a test that Mocha is retrying, by test id. */
  private readonly retried = new Map<string, LumynAttempt[]>();
  /**
   * The last attempt that ran. What the collector gathers belongs to it until the next test or suite starts: an
   * `after each` hook runs after WebdriverIO reports the result of its test.
   */
  private open?: { id: string; attempt: LumynAttempt };
  /** Metadata sent by the runtime API, by test id, over all the attempts of the test. */
  private readonly runtime = new Map<string, LumynRuntimeEvent[]>();
  private specPath = '';
  /** The text of the spec file, read once, to find the line of each test. */
  private specSource?: string;
  private relativePath = '';
  private startedAt = Date.now();

  constructor(options: LumynReporterOptions & ConstructorParameters<typeof WDIOReporter>[0] = {}) {
    // This reporter prints nothing. With these two, the base class opens no log file of its own for it (it would
    // leave an empty one in WebdriverIO's `outputDir`).
    super({ ...options, stdout: true, writeStream: options.writeStream ?? { write: () => true } });
    this.settings = options;
    this.rootDir = resolve(options.rootDir ?? process.cwd());
    this.writer = new ResultsWriter(resolve(this.rootDir, options.resultsDir ?? 'lumyn-results'));
  }

  private get scope(): string {
    return `${this.relativePath}\u0000${this.settings.project ?? ''}`;
  }

  private titlePath(title: string): string[] {
    return [...this.suitePath.filter(Boolean), title];
  }

  private idOf(title: string): string {
    return stableId(this.relativePath, this.scope, ...this.titlePath(title));
  }

  /** Gives the open attempt what was gathered since the last result: steps, screenshots, attachments, metadata. */
  private flush(): void {
    if (!this.open) return;
    const { id, attempt } = this.open;
    const { steps, events, screenshots, console: entries, requests, recording } = collector.drain();
    attempt.steps.push(...steps);
    const keep = this.settings.replay === 'always' || attempt.status === 'failed';
    if (recording && keep && this.settings.replay !== false) attempt.replay ??= this.storeReplay(recording);
    if (entries) attempt.console = [...(attempt.console ?? []), ...entries];
    if (requests) attempt.requests = [...(attempt.requests ?? []), ...requests];
    for (const shot of screenshots) {
      // Taken by the adapter or by `takeScreenshot` (in memory), or saved to a file by `saveScreenshot`.
      const file =
        shot.base64 !== undefined
          ? this.writer.writeAttachment(Buffer.from(shot.base64, 'base64'), shot.name, 'image/png', this.scope)
          : shot.path && this.writer.copyAttachment(shot.path, this.scope, { name: shot.name });
      if (file) attempt.screenshots.push({ ...file, takenAt: shot.takenAt });
    }
    if (events.length === 0) return;
    const attachments = collectRuntimeEvents(events).attachments.map((a) =>
      this.writer.writeAttachment(a.content, a.name, a.contentType, this.scope),
    );
    if (attachments.length > 0) attempt.attachments = [...(attempt.attachments ?? []), ...attachments];
    this.runtime.set(id, [...(this.runtime.get(id) ?? []), ...events]);
  }

  /**
   * Writes a recording as a replay file. It starts where the page was recorded whole: events that came before
   * (the end of the test before this one) cannot be played and are left out.
   */
  private storeReplay(recording: Recording): LumynReplay | undefined {
    try {
      const { events, truncated } = recording.read();
      const start = events.findIndex((event) => event.type === 4);
      return start === -1 ? undefined : this.writer.writeReplay(events.slice(start), this.scope, truncated);
    } catch (error) {
      console.warn('[lumyn] Could not save a replay:', error);
      return undefined;
    }
  }

  /** The error of a failed attempt. One that came from a hook says so, without WebdriverIO's "Test skipped" text. */
  private errorOf(error: unknown): LumynError {
    const stop = hookStop(error);
    if (!stop) return parseWdioError(error, this.specPath, this.rootDir);
    const raw = error as { name?: string; stack?: string };
    const parsed = parseWdioError(
      { name: raw.name, message: stop.cause, stack: raw.stack?.replace(HOOK_STOP_IN_STACK, '$1') },
      this.specPath,
      this.rootDir,
    );
    return { ...parsed, message: `${parsed.message}\n\n${duringHook(stop.hook)}` };
  }

  private lineOf(title: string): number | undefined {
    if (this.specSource === undefined) {
      try {
        this.specSource = readFileSync(this.specPath, 'utf8');
      } catch {
        this.specSource = '';
      }
    }
    return lineOfTitle(this.specSource, title);
  }

  private attempt(test: TestStats, status: LumynStatus): LumynAttempt {
    const error = test.error ?? test.errors?.[0];
    const attempt: LumynAttempt = {
      index: 0,
      status,
      startedAt: test.start.getTime(),
      durationMs: test.duration,
      error: status === 'failed' && error ? this.errorOf(error) : undefined,
      steps: [],
      screenshots: [],
    };
    this.open = { id: this.idOf(test.title), attempt };
    return attempt;
  }

  private finish(test: TestStats, status: LumynStatus): void {
    const id = this.idOf(test.title);
    const ran = status === 'passed' || status === 'failed';
    const attempts = reindex([...(this.retried.get(id) ?? []), ...(ran ? [this.attempt(test, status)] : [])]);
    this.retried.delete(id);
    const titlePath = this.titlePath(test.title);
    const errorLine = attempts.find((attempt) => attempt.error?.codeFrame)?.error?.codeFrame?.line;
    const line = this.lineOf(test.title) ?? errorLine;
    this.results.set(id, {
      id,
      title: test.title,
      titlePath,
      fullTitle: titlePath.join(' › '),
      status,
      flaky: status === 'passed' && attempts.length > 1,
      durationMs: attempts.reduce((sum, attempt) => sum + attempt.durationMs, 0),
      tags: extractTags(...titlePath),
      attempts,
      body: test.body ? truncate(test.body) : undefined,
      location: { file: this.relativePath, line },
    });
  }

  onRunnerStart(runner: RunnerStats): void {
    const spec = runner.specs[0] ?? '';
    this.specPath = spec.startsWith('file://') ? fileURLToPath(spec) : spec;
    this.relativePath = toPosix(relative(this.rootDir, this.specPath));
    this.startedAt = Date.now();
  }

  onSuiteStart(suite: SuiteStats): void {
    this.flush();
    this.suitePath.push(suite.title);
  }

  onSuiteEnd(): void {
    this.flush();
    this.suitePath.pop();
  }

  onTestStart(): void {
    this.flush();
  }

  /** True for a test that never started: a hook that ran for another test failed and stopped the suite. */
  private stoppedByHook(test: TestStats): boolean {
    const stop = hookStop(test.error ?? test.errors?.[0]);
    return stop !== undefined && stop.test !== test.title;
  }

  onTestRetry(test: TestStats): void {
    if (this.stoppedByHook(test)) return;
    const id = this.idOf(test.title);
    this.retried.set(id, [...(this.retried.get(id) ?? []), this.attempt(test, 'failed')]);
  }

  onTestPass(test: TestStats): void {
    this.finish(test, 'passed');
  }

  onTestFail(test: TestStats): void {
    // WebdriverIO fails the tests a hook stopped. They did not run: the failure belongs to the test of the hook.
    this.finish(test, this.stoppedByHook(test) ? 'skipped' : 'failed');
  }

  // `it.skip`, a test inside `describe.skip` and a test without a body: left out on purpose.
  onTestSkip(test: TestStats): void {
    this.finish(test, 'pending');
  }

  onTestPending(test: TestStats): void {
    this.finish(test, 'pending');
  }

  /**
   * A failing `before` or `beforeEach` reaches the tests it stopped as their own failure (see `onTestFail`). A
   * failing `afterEach` or `after` does not: the test already passed, so the failure of the hook is given to it here.
   */
  onHookEnd(hook: HookStats): void {
    const error = hook.error ?? hook.errors?.[0];
    if (!error || !/^"after (each|all)" hook/.test(hook.title)) return;
    const id = hook.currentTest ? this.idOf(hook.currentTest) : undefined;
    const test = (id && this.results.get(id)) || [...this.results.values()].at(-1);
    const last = test?.attempts.at(-1);
    if (!test || !last || test.status !== 'passed') return;
    last.status = 'failed';
    const parsed = parseWdioError(error, this.specPath, this.rootDir);
    const kind = /^"(after (?:each|all))"/.exec(hook.title)?.[1] ?? 'after each';
    last.error = { ...parsed, message: `${parsed.message}\n\n${duringHook(kind)}` };
    test.status = 'failed';
    test.flaky = false;
  }

  onRunnerEnd(runner: RunnerStats): void {
    this.flush();
    for (const [id, events] of this.runtime) {
      const test = this.results.get(id);
      if (test) Object.assign(test, collectRuntimeEvents(events).meta);
    }
    const project = this.settings.project;
    let spec: LumynSpecResult = {
      schemaVersion: SCHEMA_VERSION,
      id: stableId(this.relativePath, project ?? ''),
      runId: this.runId,
      relativePath: this.relativePath,
      name: this.relativePath.split('/').pop() ?? this.relativePath,
      project,
      startedAt: this.startedAt,
      durationMs: Date.now() - this.startedAt,
      tests: [...this.results.values()],
      error: this.specError(runner),
    };
    if (runner.specFileAttempt > 0) {
      const previous = this.readSpec(spec.id);
      if (previous) spec = mergeSpecAttempts(previous, spec);
    }
    this.writer.writeSpec(spec);

    // shortcut: a multiremote session has several browsers and is reported without one, until someone needs it.
    const capabilities = (runner.isMultiRemote ? {} : runner.capabilities) as Record<string, unknown>;
    const browser = browserName(capabilities.browserName);
    const version = capabilities.browserVersion ?? capabilities.version;
    this.writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId: this.runId,
      title: this.settings.reportTitle,
      startedAt: this.startedAt,
      finishedAt: Date.now(),
      environment: {
        framework: { name: 'webdriverio', version: frameworkVersion() },
        browser: browser ? { name: browser, version: typeof version === 'string' ? version : undefined } : undefined,
        os: { name: os.platform(), version: os.release() },
        node: process.version,
        baseUrl: baseUrlOf(runner),
        ci: detectCi(),
        custom: this.settings.environment,
      },
    });
  }

  /**
   * The file could not run at all (syntax error, failing import…): WebdriverIO counts a failure and reports no
   * test. It prints the cause in its own output and usually gives the reporter none.
   */
  private specError(runner: RunnerStats): string | undefined {
    if (this.results.size > 0 || !(runner.error || (runner.failures ?? 0) > 0)) return undefined;
    if (runner.error) return stripAnsi(String(runner.error));
    return 'WebdriverIO could not run this spec file (a failing import or a syntax error, for example). The cause is in the output of the run.';
  }

  private readSpec(id: string): LumynSpecResult | undefined {
    const file = join(this.writer.resultsDir, `spec-${id}.json`);
    if (!existsSync(file)) return undefined;
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as LumynSpecResult;
    } catch {
      return undefined;
    }
  }
}
