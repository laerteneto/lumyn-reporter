import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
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
  type LumynRunInfo,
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
  /** Which attempts keep their video, where the browser records one: the failed ones, all, or none (default). */
  video?: 'on-failure' | 'always' | false;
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

/** The version in a `package.json`, when the file is there and is the package asked for. */
function versionIn(file: string, name: string): string | undefined {
  try {
    if (!existsSync(file)) return undefined;
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string };
    return manifest.name === name ? manifest.version : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The version of WebdriverIO the project runs: the one installed in the project (or in a folder above it, in a
 * monorepo). When it is not found there, the version of `@wdio/reporter`, a dependency of this package that
 * WebdriverIO releases with the same number; its `package.json` is not exported, so it is found next to its entry.
 */
export function frameworkVersion(rootDir: string): string | undefined {
  let dir = rootDir;
  for (let depth = 0; depth < 8; depth++) {
    for (const name of ['webdriverio', '@wdio/cli']) {
      const version = versionIn(join(dir, 'node_modules', name, 'package.json'), name);
      if (version) return version;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  try {
    dir = dirname(fileURLToPath(import.meta.resolve('@wdio/reporter')));
    for (let depth = 0; depth < 5; depth++) {
      const version = versionIn(join(dir, 'package.json'), '@wdio/reporter');
      if (version) return version;
      dir = dirname(dir);
    }
  } catch {
    // Not resolvable here: the report just shows no version.
  }
  return undefined;
}

/**
 * The first place of a stack that is code of the project: the spec file, a page object, a helper. WebdriverIO
 * suites usually keep the selectors and the actions in page objects, so the line that failed is often there.
 */
export function projectFrame(
  stack: string | undefined,
  rootDir: string,
): { file: string; line: number; column: number } | undefined {
  for (const raw of (stack ?? '').split('\n')) {
    const match = /^\s*at .*?\(?((?:file:\/\/)?[^()\s]+):(\d+):(\d+)\)?\s*$/.exec(raw);
    if (!match) continue;
    let file = match[1];
    try {
      if (file.startsWith('file://')) file = fileURLToPath(file);
    } catch {
      continue;
    }
    const inside = toPosix(relative(rootDir, file));
    if (!isAbsolute(file) || inside.startsWith('..') || inside.split('/').includes('node_modules')) continue;
    return { file, line: Number(match[2]), column: Number(match[3]) };
  }
  return undefined;
}

/**
 * Turns the error of a WebdriverIO test into a Lumyn error, with the code around the line that failed: the first
 * line of the stack inside the project, or the one in the spec file when the project folder is not known to hold it.
 */
export function parseWdioError(error: unknown, specPath: string, rootDir: string): LumynError {
  const raw = (error ?? {}) as { name?: string; message?: string; stack?: string };
  const name = raw.name || 'Error';
  let message = stripAnsi(String(raw.message ?? error ?? '')).trim();
  // Jasmine starts the message with the name of the error (`Error: element wasn't found`): once is enough.
  if (message.startsWith(`${name}: `)) message = message.slice(name.length + 2);
  const stack = raw.stack ? stripAnsi(raw.stack) : undefined;
  // Cucumber keeps only the first line of the message of a failed step; the stack still starts with all of it
  // (the expected and the received values of an assertion).
  const head = (stack ?? '').split(/\n\s+at /)[0].trim();
  const whole = head.startsWith(`${name}: `) ? head.slice(name.length + 2) : head;
  if (message && whole.length > message.length && whole.startsWith(message)) message = whole;
  const frame = projectFrame(stack, rootDir);
  const inSpec = frame ? undefined : locationInStack(stack, specPath);
  const place = frame ?? (inSpec && { file: specPath, ...inSpec });
  return {
    name,
    message: truncate(message),
    stack: stack ? truncate(stack) : undefined,
    codeFrame: place ? codeFrameFromSource(place.file, place.line, place.column, { rootDir }) : undefined,
  };
}

/**
 * What WebdriverIO puts in the error of the tests a failing hook stopped: the title Mocha gives the hook, then the
 * cause. The title is `"before each" hook`, then `: name` for a hook with a name, then `for "test"`, or
 * `in "suite"` for a `before` hook of a suite whose tests are all in suites inside it.
 */
const HOOK_STOP = 'Test skipped due to failure in hook "';
const HOOK_KIND = /^"((?:before|after) (?:each|all))" hook/;

/**
 * A failing `before` or `beforeEach` hook: WebdriverIO fails every test the hook stopped, all with the same text.
 * This tells the test the hook ran for from the ones that never started, and gives the cause without that text.
 * The text is read piece by piece: titles are written by the user, and can be long.
 */
export function hookStop(error: unknown): { hook: string; test?: string; cause: string } | undefined {
  const message = String((error as { message?: unknown } | undefined)?.message ?? '');
  if (!message.startsWith(HOOK_STOP)) return undefined;
  const rest = message.slice(HOOK_STOP.length);
  const kind = HOOK_KIND.exec(rest);
  const end = kind ? rest.indexOf('": ', kind[0].length) : -1;
  if (!kind || end === -1) return undefined;
  // What follows `hook`: nothing, `: name`, ` for "test"`, ` in "suite"`, or a name and then one of the two.
  const title = rest.slice(kind[0].length, end);
  const named = title.startsWith(': ');
  const forAt = named ? title.indexOf(' for "') : title.startsWith(' for "') ? 0 : -1;
  const test = forAt !== -1 && title.endsWith('"') ? title.slice(forAt + 6, -1) : undefined;
  return { hook: kind[1], test, cause: rest.slice(end + 3) };
}

/** The sentence that says an error came from a hook. The report reads the hook from it (and so from Cypress's). */
const duringHook = (hook: string) =>
  `Because this error occurred during ${hook.startsWith('a') ? 'an' : 'a'} \`${hook}\` hook, the remaining tests of the suite were skipped.`;

/** The most steps kept for one attempt, like the Cypress adapter. */
export const MAX_STEPS = 2000;

const DECLARES_TEST = /\b(?:it|specify|test)(?:\.\w+)*\s*\(/;

/**
 * The line where a test is declared. Mocha does not tell, so it is looked for in the text of the file: the lines
 * that have the title between quotes, the ones with `it(` first. `occurrence` picks among tests with the same
 * title (0 for the first to run). A title built at run time is written nowhere, and has no line.
 */
export function lineOfTitle(source: string, title: string, occurrence = 0): number | undefined {
  if (!title) return undefined;
  const quoted = ["'", '"', '`'].map((quote) => `${quote}${title}${quote}`);
  const lines = source.split('\n');
  const found = lines.flatMap((line, index) => (quoted.some((text) => line.includes(text)) ? [index] : []));
  const declared = found.filter((index) => DECLARES_TEST.test(lines[index]));
  const candidates = declared.length > 0 ? declared : found;
  const index = candidates[Math.min(occurrence, candidates.length - 1)];
  return index === undefined ? undefined : index + 1;
}

/** The line of a scenario in a feature file: `Scenario: <title>`, also as `Example:` or `Scenario Outline:`. */
export function lineOfScenario(source: string, title: string): number | undefined {
  if (!title) return undefined;
  const index = source
    .split('\n')
    .findIndex(
      (line) => /^\s*(?:Scenario(?: Outline| Template)?|Example)\s*:/.test(line) && line.trim().endsWith(title),
    );
  return index === -1 ? undefined : index + 1;
}

/** Cucumber tags as WebdriverIO gives them (`@smoke`, or `{ name: '@smoke' }`), without the `@`. */
function tagNames(tags: unknown): string[] {
  return (Array.isArray(tags) ? tags : [])
    .map((tag) => String((tag as { name?: unknown } | null)?.name ?? tag ?? ''))
    .map((tag) => tag.replace(/^@/, ''))
    .filter(Boolean);
}

/** Numbers the attempts in place: the reporter still adds to the last one after the test is recorded. */
function reindex(attempts: LumynAttempt[]): LumynAttempt[] {
  attempts.forEach((attempt, index) => (attempt.index = index));
  return attempts;
}

/** What a run file says about where the tests ran. Shared with the launcher, which writes one for a dead worker. */
export function environmentOf(
  rootDir: string,
  capabilities: unknown,
  baseUrl?: string,
  custom?: Record<string, string>,
): LumynRunInfo['environment'] {
  const caps = (capabilities ?? {}) as Record<string, unknown>;
  const browser = browserName(caps.browserName);
  const version = caps.browserVersion ?? caps.version;
  return {
    framework: { name: 'webdriverio', version: frameworkVersion(rootDir) },
    browser: browser ? { name: browser, version: typeof version === 'string' ? version : undefined } : undefined,
    os: { name: os.platform(), version: os.release() },
    node: process.version,
    baseUrl,
    ci: detectCi(),
    custom,
  };
}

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
  private open?: { id: string; attempt: LumynAttempt; rerunOf?: LumynAttempt };
  /** Metadata sent by the runtime API, by test id, over all the attempts of the test. */
  private readonly runtime = new Map<string, LumynRuntimeEvent[]>();
  private specPath = '';
  /** The text of the spec file, read once, to find the line of each test. */
  private specSource?: string;
  /** How many tests with each title were reported, to tell tests with the same title apart in the file. */
  private readonly titles = new Map<string, number>();
  /** How many tests ended with each title path: a second test with the same one is another test, not the first. */
  private readonly ended = new Map<string, number>();
  /** The test that carries the failure of a hook that names no test, by the text of that failure. */
  private readonly hookOwners = new Map<string, string>();
  /** The title of the test that started and did not end yet. */
  private started?: string;
  private relativePath = '';
  /** The first spec file of the worker, and whether it runs several (`specs: [['a', 'b']]`). */
  private firstPath = '';
  private grouped = false;
  private startedAt = Date.now();
  /**
   * Cucumber: WebdriverIO reports a scenario as a suite and each Gherkin step as a test. Here the scenario is the
   * test and its Gherkin steps are steps, with the commands they ran inside them.
   */
  private cucumber = false;
  private featureTags: string[] = [];
  private gherkinSteps = 0;
  private scenario?: {
    id: string;
    title: string;
    titlePath: string[];
    tags: string[];
    startedAt: number;
    failed: boolean;
    ran: boolean;
    error?: unknown;
    step?: string;
  };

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

  private pathKey(title: string): string {
    return [this.relativePath, ...this.titlePath(title)].join('\u0000');
  }

  /**
   * The id of the test that is running. Two tests of a suite can have the same title: the second gets a suffix,
   * like the rows of a scenario outline. `ended` asks for the test with this title that ended last.
   */
  private idOf(title: string, ended = false): string {
    const count = this.ended.get(this.pathKey(title)) ?? 0;
    const occurrence = ended ? Math.max(0, count - 1) : count;
    return stableId(
      this.relativePath,
      this.scope,
      ...this.titlePath(title),
      ...(occurrence > 0 ? [String(occurrence)] : []),
    );
  }

  /**
   * A worker can run several spec files as one (`specs: [['a', 'b']]`): each suite and test says which file it is
   * in, and what follows (ids, lines, code frames) is of that file.
   */
  private useFile(file?: string): void {
    if (!this.grouped || !file) return;
    const path = file.startsWith('file://') ? fileURLToPath(file) : file;
    if (!isAbsolute(path) || path === this.specPath) return;
    this.specPath = path;
    this.relativePath = toPosix(relative(this.rootDir, path));
    this.specSource = undefined;
  }

  /** Gives the open attempt what was gathered since the last result: steps, screenshots, attachments, metadata. */
  private flush(): void {
    if (!this.open) return;
    const { id, attempt } = this.open;
    const { steps, events, screenshots, console: entries, requests, recording, files, video } = collector.drain();
    // A step still running when the attempt ended (a command cut by the timeout of the test, a `lumyn.step` that
    // never returned) ends as the attempt did. Left as it was, the step that explains a timeout would not look failed.
    const end = attempt.startedAt + attempt.durationMs;
    for (const step of steps) {
      // (A Gherkin step that was skipped ended, with no time: it stays as it is.)
      if (step.state !== 'pending' || step.durationMs !== undefined) continue;
      step.state = attempt.status === 'failed' ? 'failed' : 'passed';
      step.durationMs ??= Math.max(0, end - step.startedAt);
    }
    // A loop of thousands of commands would make a report nobody can open: the first ones are kept.
    attempt.steps.push(...steps.slice(0, Math.max(0, MAX_STEPS - attempt.steps.length)));
    const copied = files.flatMap((file) => {
      const stored = this.writer.copyAttachment(file.path, this.scope, {
        name: file.name,
        contentType: file.contentType,
      });
      return stored ? [stored] : [];
    });
    if (copied.length > 0) attempt.attachments = [...(attempt.attachments ?? []), ...copied];
    // A test WebdriverIO retried by itself and that passed in the end still failed on the way: its recording, which
    // holds every attempt, is kept with the attempt that failed.
    const failedOnTheWay = attempt.status === 'failed' ? undefined : this.open.rerunOf;
    const keep = this.settings.replay === 'always' || attempt.status === 'failed' || failedOnTheWay !== undefined;
    if (recording && keep && this.settings.replay !== false) {
      const owner = failedOnTheWay ?? attempt;
      owner.replay ??= this.storeReplay(recording);
    }
    // Like the replay, the video of a test that failed on the way belongs to the attempt that failed.
    if (video) this.storeVideo(video.path, failedOnTheWay ?? attempt);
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
    const raw = error as { name?: string; message?: unknown; stack?: string };
    // WebdriverIO's "Test skipped…" text, which the stack repeats in its first line.
    const message = String(raw.message ?? '');
    const skipped = message.slice(0, message.length - stop.cause.length);
    const parsed = parseWdioError(
      { name: raw.name, message: stop.cause, stack: raw.stack?.replace(skipped, '') },
      this.specPath,
      this.rootDir,
    );
    return { ...parsed, message: `${parsed.message}\n\n${duringHook(stop.hook)}` };
  }

  /** The text of the spec file, or nothing when it cannot be read. */
  private source(): string {
    if (this.specSource === undefined) {
      try {
        this.specSource = readFileSync(this.specPath, 'utf8');
      } catch {
        this.specSource = '';
      }
    }
    return this.specSource;
  }

  private lineOf(title: string): number | undefined {
    const key = `${this.relativePath}\u0000${title}`;
    const occurrence = this.titles.get(key) ?? 0;
    this.titles.set(key, occurrence + 1);
    return lineOfTitle(this.source(), title, occurrence);
  }

  /** Keeps the video of an attempt as an attachment when the option says so, and removes the file it came from. */
  private storeVideo(path: string, attempt?: LumynAttempt): void {
    try {
      const keep =
        this.settings.video === 'always' || (this.settings.video === 'on-failure' && attempt?.status === 'failed');
      const stored =
        attempt && keep && this.writer.copyAttachment(path, this.scope, { name: 'video', contentType: 'video/webm' });
      if (attempt && stored) attempt.attachments = [...(attempt.attachments ?? []), stored];
    } catch (error) {
      console.warn('[lumyn] Could not save a video:', error);
    }
    // The browser wrote it to a folder of the adapter: once copied, or not wanted, it is only taking space.
    rmSync(path, { force: true });
  }

  /** What the collector gathered belongs to no attempt (a scenario with no step that ran): it is let go. */
  private discard(): void {
    const { video } = collector.drain();
    if (video) this.storeVideo(video.path);
  }

  private beginScenario(suite: SuiteStats): void {
    const key = `${this.relativePath}\u0000${suite.title}`;
    const occurrence = this.titles.get(key) ?? 0;
    this.titles.set(key, occurrence + 1);
    const titlePath = this.titlePath(suite.title);
    this.scenario = {
      // The rows of a scenario outline can end up with the same title: each one is still its own test.
      id: stableId(this.relativePath, this.scope, ...titlePath, ...(occurrence > 0 ? [String(occurrence)] : [])),
      title: suite.title,
      titlePath,
      tags: [...new Set([...this.featureTags, ...tagNames(suite.tags), ...extractTags(...titlePath)])],
      startedAt: Date.now(),
      failed: false,
      ran: false,
    };
  }

  /** A Gherkin step started: it becomes a step that holds the commands it runs. */
  private gherkinStart(test: TestStats): void {
    if (!this.scenario) return;
    const id = `gherkin-${this.gherkinSteps++}`;
    this.scenario.step = id;
    collector.runtime({
      type: 'step:start',
      step: { id, name: 'step', message: test.title, state: 'pending', kind: 'parent', startedAt: Date.now() },
    });
  }

  private gherkinEnd(test: TestStats, state: 'passed' | 'failed' | 'pending'): void {
    const scenario = this.scenario;
    if (!scenario) return;
    // WebdriverIO reports a step it skipped without starting it first in some versions: start it here then.
    if (!scenario.step) this.gherkinStart(test);
    const error = test.error ?? test.errors?.[0];
    if (state === 'failed') {
      scenario.failed = true;
      scenario.error ??= error ?? new Error(`The step "${test.title}" failed`);
    }
    if (state !== 'pending') scenario.ran = true;
    collector.runtime({
      type: 'step:end',
      id: scenario.step ?? '',
      state,
      durationMs: state === 'pending' ? 0 : (test.duration ?? 0),
      error:
        state === 'failed'
          ? String((error as { message?: unknown } | undefined)?.message ?? '').split('\n')[0]
          : undefined,
    });
    scenario.step = undefined;
  }

  /** The attempt of the scenario that just ended, with what the collector gathered while it ran. */
  private scenarioAttempt(status: LumynStatus): LumynAttempt {
    const scenario = this.scenario!;
    const attempt: LumynAttempt = {
      index: 0,
      status,
      startedAt: scenario.startedAt,
      durationMs: Math.max(0, Date.now() - scenario.startedAt),
      error: status === 'failed' && scenario.error ? this.errorOf(scenario.error) : undefined,
      steps: [],
      screenshots: [],
    };
    this.open = { id: scenario.id, attempt };
    this.flush();
    this.open = undefined;
    return attempt;
  }

  /** Cucumber runs the scenario again (`retry`): what ran so far is a failed attempt of it. */
  private retryScenario(): void {
    const scenario = this.scenario;
    if (!scenario) return;
    this.retried.set(scenario.id, [...(this.retried.get(scenario.id) ?? []), this.scenarioAttempt('failed')]);
    Object.assign(scenario, { startedAt: Date.now(), failed: false, ran: false, error: undefined, step: undefined });
  }

  private endScenario(): void {
    const scenario = this.scenario;
    if (!scenario) return;
    const status: LumynStatus = scenario.failed ? 'failed' : scenario.ran ? 'passed' : 'pending';
    const earlier = this.retried.get(scenario.id) ?? [];
    this.retried.delete(scenario.id);
    // A scenario with no step that ran (all skipped, or none written) has no attempt of its own.
    const last = status === 'pending' ? [] : [this.scenarioAttempt(status)];
    if (status === 'pending') this.discard();
    const attempts = reindex([...earlier, ...last]);
    this.results.set(scenario.id, {
      id: scenario.id,
      title: scenario.title,
      titlePath: scenario.titlePath,
      fullTitle: scenario.titlePath.join(' › '),
      status,
      flaky: status === 'passed' && attempts.length > 1,
      durationMs: attempts.reduce((sum, attempt) => sum + attempt.durationMs, 0),
      tags: scenario.tags,
      attempts,
      location: { file: this.relativePath, line: lineOfScenario(this.source(), scenario.title) },
    });
    this.scenario = undefined;
  }

  private attempt(test: TestStats, status: LumynStatus): LumynAttempt {
    const error = test.error ?? test.errors?.[0];
    const attempt: LumynAttempt = {
      index: 0,
      status,
      startedAt: test.start?.getTime() ?? Date.now(),
      durationMs: test.duration ?? 0,
      error: status === 'failed' && error ? this.errorOf(error) : undefined,
      steps: [],
      screenshots: [],
    };
    this.open = { id: this.idOf(test.title), attempt };
    return attempt;
  }

  /**
   * The attempts WebdriverIO made before the one it reported, when it retried the test by itself. It tells how many
   * and nothing else, so each one says only that: the steps of all of them are in the attempt that was reported.
   */
  private rerunAttempts(test: TestStats, times: number): LumynAttempt[] {
    return Array.from({ length: times }, (_, index) => ({
      index,
      status: 'failed' as const,
      startedAt: test.start.getTime(),
      durationMs: 0,
      error: {
        name: 'Error',
        message: `This attempt failed and WebdriverIO ran the test again (retry ${index + 1} of ${times}). WebdriverIO reports no error for an attempt it retries by itself. The steps of every attempt are in the last one, and the replay shows them all.`,
      },
      steps: [],
      screenshots: [],
    }));
  }

  private finish(test: TestStats, status: LumynStatus): void {
    this.useFile(test.file);
    const id = this.idOf(test.title);
    // A test that started and then left itself out (`this.skip()`) ran some commands: they stay with it, in an
    // attempt of its own, and not with the test before it.
    const ran = status === 'passed' || status === 'failed' || (status === 'pending' && this.started === test.title);
    this.started = undefined;
    const reruns = collector.takeReruns();
    // Retries of Mocha come as events, each with its error: those are used when there are any.
    const own = this.retried.has(id) || !ran || reruns === 0 ? [] : this.rerunAttempts(test, reruns);
    const earlier = this.retried.get(id) ?? own;
    const attempts = reindex([...earlier, ...(ran ? [this.attempt(test, status)] : [])]);
    if (this.open && own.length > 0) this.open.rerunOf = own[0];
    this.retried.delete(id);
    this.ended.set(this.pathKey(test.title), (this.ended.get(this.pathKey(test.title)) ?? 0) + 1);
    const titlePath = this.titlePath(test.title);
    const line = this.lineOf(test.title);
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
    this.firstPath = this.relativePath;
    this.grouped = runner.specs.length > 1;
    this.startedAt = Date.now();
    this.cucumber = (runner.config as { framework?: unknown } | undefined)?.framework === 'cucumber';
  }

  onSuiteStart(suite: SuiteStats): void {
    this.flush();
    // What comes next is not of the last test anymore: the `before` hook of this suite runs now, and its steps
    // wait in the collector for the first test of the suite.
    this.open = undefined;
    this.useFile(suite.file);
    if (this.cucumber && suite.type === 'scenario') return this.beginScenario(suite);
    if (this.cucumber) this.featureTags = tagNames(suite.tags);
    this.suitePath.push(suite.title);
  }

  onSuiteEnd(): void {
    if (this.scenario) return this.endScenario();
    this.flush();
    this.suitePath.pop();
  }

  onSuiteRetry(): void {
    this.retryScenario();
  }

  onTestStart(test?: TestStats): void {
    if (this.scenario) {
      if (test) this.gherkinStart(test);
      return;
    }
    this.flush();
    this.started = test?.title;
  }

  /** True for a test that never started: a hook that ran for another test failed and stopped the suite. */
  private stoppedByHook(test: TestStats): boolean {
    const error = test.error ?? test.errors?.[0];
    const stop = hookStop(error);
    if (!stop) return false;
    if (stop.test !== undefined) return stop.test !== test.title;
    // A `before` hook that names no test (its suite has none of its own): the first test it stopped carries the
    // failure, and the others did not run.
    this.useFile(test.file);
    const key = String((error as { message?: unknown }).message);
    const id = this.idOf(test.title);
    if (!this.hookOwners.has(key)) this.hookOwners.set(key, id);
    return this.hookOwners.get(key) !== id;
  }

  onTestRetry(test: TestStats): void {
    if (this.scenario) return this.gherkinEnd(test, 'failed');
    if (this.stoppedByHook(test)) return;
    this.useFile(test.file);
    const id = this.idOf(test.title);
    this.retried.set(id, [...(this.retried.get(id) ?? []), this.attempt(test, 'failed')]);
  }

  onTestPass(test: TestStats): void {
    if (this.scenario) return this.gherkinEnd(test, 'passed');
    this.finish(test, 'passed');
  }

  onTestFail(test: TestStats): void {
    if (this.scenario) return this.gherkinEnd(test, 'failed');
    // WebdriverIO fails the tests a hook stopped. They did not run: the failure belongs to the test of the hook.
    this.finish(test, this.stoppedByHook(test) ? 'skipped' : 'failed');
  }

  // `it.skip`, a test inside `describe.skip` and a test without a body: left out on purpose.
  onTestSkip(test: TestStats): void {
    if (this.scenario) return this.gherkinEnd(test, 'pending');
    this.finish(test, 'pending');
  }

  onTestPending(test: TestStats): void {
    if (this.scenario) return this.gherkinEnd(test, 'pending');
    this.finish(test, 'pending');
  }

  /**
   * A failing `before` or `beforeEach` reaches the tests it stopped as their own failure (see `onTestFail`). A
   * failing `afterEach` or `after` does not: the test already passed, so the failure of the hook is given to it here.
   */
  onHookEnd(hook: HookStats): void {
    const error = hook.error ?? hook.errors?.[0];
    // Cucumber reports a failing `Before` or `After` only here, with no failed step: the scenario failed.
    if (this.scenario) {
      if (error) Object.assign(this.scenario, { failed: true, ran: true, error: this.scenario.error ?? error });
      return;
    }
    if (!error || !/^"after (each|all)" hook/.test(hook.title)) return;
    const id = hook.currentTest ? this.idOf(hook.currentTest, true) : undefined;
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
    // One spec per file: a worker that ran several files as one reports each of them.
    const files = new Map<string, LumynTest[]>([[this.firstPath, []]]);
    for (const test of this.results.values()) {
      const file = test.location?.file ?? this.firstPath;
      files.set(file, [...(files.get(file) ?? []), test]);
    }
    for (const [relativePath, tests] of files) {
      let spec: LumynSpecResult = {
        schemaVersion: SCHEMA_VERSION,
        id: stableId(relativePath, project ?? ''),
        runId: this.runId,
        relativePath,
        name: relativePath.split('/').pop() ?? relativePath,
        project,
        startedAt: this.startedAt,
        // shortcut: files run as one share the time of the worker, until WebdriverIO times each of them.
        durationMs: Date.now() - this.startedAt,
        tests,
        error: relativePath === this.firstPath ? this.specError(runner) : undefined,
      };
      if (runner.specFileAttempt > 0) {
        const previous = this.readSpec(spec.id);
        if (previous) spec = mergeSpecAttempts(previous, spec);
      }
      this.writer.writeSpec(spec);
    }

    // shortcut: a multiremote session has several browsers and is reported without one, until someone needs it.
    const capabilities = runner.isMultiRemote ? {} : runner.capabilities;
    this.writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId: this.runId,
      title: this.settings.reportTitle,
      startedAt: this.startedAt,
      finishedAt: Date.now(),
      environment: environmentOf(this.rootDir, capabilities, baseUrlOf(runner), this.settings.environment),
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
