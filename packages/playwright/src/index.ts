/**
 * Lumyn — Playwright adapter. Register it in `playwright.config.ts`:
 *
 *   reporter: [
 *     ['list'],
 *     ['playwright-lumyn-reporter', { reportTitle: 'My App — E2E' }],
 *   ],
 */
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { dirname, extname, relative, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestError,
  TestResult,
  TestStep,
} from '@playwright/test/reporter';
import {
  SCHEMA_VERSION,
  ResultsWriter,
  detectCi,
  extractTags,
  generateReportSafely,
  normalizeStatus,
  stableId,
  toPosix,
  type LumynAttachment,
  type LumynAttempt,
  type LumynConsoleEntry,
  type LumynError,
  type LumynLink,
  type LumynParameter,
  type LumynSeverity,
  type LumynTestMeta,
  type LumynSpecResult,
  type LumynStatus,
  type LumynStep,
  type LumynTest,
} from 'lumyn';

export interface LumynPlaywrightOptions {
  /** Where raw results are written, relative to the config file. Default: `lumyn-results`. */
  resultsDir?: string;
  /** Where the HTML report is generated, relative to the config file. Default: `lumyn-report`. */
  reportDir?: string;
  /** Title shown in the report. Default: `Lumyn Test Report`. */
  reportTitle?: string;
  /** Delete previous results when the run starts. Default: `true`. */
  cleanResults?: boolean;
  /** Generate the HTML report when the run ends. Default: `true`. */
  generateReport?: boolean;
  /** Extra environment information shown in the report, e.g. `{ 'App version': '2.4.1', Server: 'staging' }`. */
  environment?: Record<string, string>;
}

/** Attachment written by the optional `playwright-lumyn-reporter/fixture` with the browser console. */
export const CONSOLE_ATTACHMENT = 'lumyn-console';

const SEVERITIES = new Set<LumynSeverity>(['blocker', 'critical', 'normal', 'minor', 'trivial']);

type Annotation = { type: string; description?: string };

/**
 * Lumyn metadata from Playwright annotations:
 * `{ type: 'severity' | 'owner' | 'description' | 'issue' | 'tms' | 'link' | 'epic' | 'feature' | 'story', description }`
 * and `{ type: 'parameter', description: 'name=value' }` for data-driven tests.
 */
export function metaFromAnnotations(annotations: Annotation[]): LumynTestMeta {
  const meta: LumynTestMeta = {};
  const links: LumynLink[] = [];
  const parameters: LumynParameter[] = [];
  for (const { type, description } of annotations) {
    if (!description) continue;
    const kind = type.toLowerCase();
    if (kind === 'severity' && SEVERITIES.has(description.toLowerCase() as LumynSeverity)) {
      meta.severity = description.toLowerCase() as LumynSeverity;
    } else if (kind === 'owner') meta.owner = description;
    else if (kind === 'description') meta.description = description;
    else if (kind === 'issue' || kind === 'tms' || kind === 'link') links.push({ type: kind, url: description });
    else if (kind === 'epic' || kind === 'feature' || kind === 'story') meta[kind] = description;
    else if (kind === 'parameter') {
      const separator = description.search(/[=:]/);
      parameters.push(
        separator > 0
          ? { name: description.slice(0, separator).trim(), value: description.slice(separator + 1).trim() }
          : { name: description, value: '' },
      );
    }
  }
  if (links.length > 0) meta.links = links;
  if (parameters.length > 0) meta.parameters = parameters;
  return meta;
}

// Playwright colors its messages with ANSI escape codes; the control character is intentional.
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
const stripAnsi = (text: string) => text.replace(ANSI, '');
const MAX_TEXT = 10_000;
const truncate = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Step categories that represent something the test did. Fixtures and internal steps are noise. */
const VISIBLE_CATEGORIES = new Set(['pw:api', 'expect', 'test.step']);

function hookLabel(title: string): string {
  const t = title.toLowerCase();
  if (/before\s*each/.test(t)) return 'before each';
  if (/after\s*each/.test(t)) return 'after each';
  if (/before\s*all/.test(t)) return 'before all';
  if (/after\s*all/.test(t)) return 'after all';
  if (t.startsWith('before')) return 'before hooks';
  if (t.startsWith('after')) return 'after hooks';
  return t;
}

function splitTitle(step: TestStep): { name: string; message: string } {
  if (step.category === 'test.step') return { name: 'step', message: step.title };
  // Titles look like `Click`, `Fill "secret"`, `Expect "toHaveText"`; the target (locator, URL) is in `subtitle`.
  const match = /^(\S+)\s*(.*)$/s.exec(step.title);
  const name = match ? match[1].toLowerCase() : step.category;
  const rest = match ? match[2] : step.title;
  const subtitle = (step as TestStep & { subtitle?: string }).subtitle;
  return { name, message: [subtitle, rest].filter(Boolean).join('  ') };
}

function relativePosix(base: string, file: string): string {
  return toPosix(relative(base, file));
}

function convertError(error: TestError | undefined, base: string): LumynError | undefined {
  if (!error) return undefined;
  const raw = stripAnsi(error.message ?? error.value ?? 'Error');
  const match = /^(\w*Error):\s*/.exec(raw);
  const location = error.location;
  return {
    name: match?.[1] ?? 'Error',
    message: truncate(match ? raw.slice(match[0].length) : raw),
    stack: error.stack ? truncate(stripAnsi(error.stack)) : undefined,
    codeFrame:
      error.snippet && location
        ? {
            frame: stripAnsi(error.snippet),
            file: relativePosix(base, location.file),
            line: location.line,
            column: location.column,
            language: extname(location.file).slice(1) || undefined,
          }
        : undefined,
  };
}

function flattenSteps(steps: TestStep[], out: LumynStep[], depth: number, hook: string | undefined, prefix: string) {
  steps.forEach((step, index) => {
    const id = `${prefix}${index}`;
    if (step.category === 'hook') {
      flattenSteps(step.steps, out, 0, hookLabel(step.title), `${id}.`);
      return;
    }
    if (step.category === 'fixture') return;
    if (VISIBLE_CATEGORIES.has(step.category)) {
      const { name, message } = splitTitle(step);
      out.push({
        id,
        name,
        message: truncate(message, 2000),
        state: step.error ? 'failed' : 'passed',
        kind: depth === 0 ? 'parent' : 'child',
        depth: depth > 0 ? depth : undefined,
        hook,
        startedAt: step.startTime.getTime(),
        durationMs: Math.max(step.duration, 0),
        error: step.error ? truncate(stripAnsi(step.error.message ?? '').split('\n')[0], 2000) : undefined,
      });
      flattenSteps(step.steps, out, depth + 1, hook, `${id}.`);
      return;
    }
    flattenSteps(step.steps, out, depth, hook, `${id}.`);
  });
}

/** Describe blocks + test title, without the project and file levels. */
function titlePathOf(test: TestCase): string[] {
  const titles: string[] = [test.title];
  let suite: Suite | undefined = test.parent;
  while (suite && suite.type === 'describe') {
    titles.unshift(suite.title);
    suite = suite.parent;
  }
  return titles;
}

function projectOf(test: TestCase): string | undefined {
  return test.parent.project()?.name || undefined;
}

interface TestEntry {
  test: TestCase;
  attempts: LumynAttempt[];
  /** Runtime annotations (`test.info().annotations`) of the latest attempt. */
  annotations: Annotation[];
}

interface SpecBucket {
  file: string;
  project?: string;
  tests: Map<string, TestEntry>;
}

export default class LumynReporter implements Reporter {
  private readonly options: LumynPlaywrightOptions;
  private writer!: ResultsWriter;
  private baseDir = process.cwd();
  private reportDir = '';
  private config?: FullConfig;
  private root?: Suite;
  private runId = randomUUID();
  private startedAt = Date.now();
  private specs = new Map<string, SpecBucket>();

  constructor(options: LumynPlaywrightOptions = {}) {
    this.options = options;
  }

  printsToStdio(): boolean {
    return false;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.config = config;
    this.root = suite;
    this.baseDir = config.configFile ? dirname(config.configFile) : config.rootDir;
    this.writer = new ResultsWriter(resolve(this.baseDir, this.options.resultsDir ?? 'lumyn-results'));
    this.reportDir = resolve(this.baseDir, this.options.reportDir ?? 'lumyn-report');
    this.runId = randomUUID();
    this.startedAt = Date.now();
    this.writer.prepare(this.options.cleanResults !== false);
  }

  private bucketOf(test: TestCase) {
    const file = relativePosix(this.baseDir, test.location.file);
    const project = projectOf(test);
    const key = `${file}\u0000${project ?? ''}`;
    let bucket = this.specs.get(key);
    if (!bucket) {
      bucket = { file, project, tests: new Map() };
      this.specs.set(key, bucket);
    }
    let entry = bucket.tests.get(test.id);
    if (!entry) {
      entry = { test, attempts: [], annotations: [] };
      bucket.tests.set(test.id, entry);
    }
    return { key, entry };
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (!this.writer) return;
    const { key, entry } = this.bucketOf(test);

    // Copy attachments right away: Playwright may reuse its output folder on the next run.
    const screenshots: LumynAttachment[] = [];
    const attachments: LumynAttachment[] = [];
    let browserConsole: LumynConsoleEntry[] | undefined;
    for (const attachment of result.attachments) {
      if (attachment.name === CONSOLE_ATTACHMENT) {
        try {
          const raw =
            attachment.body?.toString('utf8') ?? (attachment.path ? readFileSync(attachment.path, 'utf8') : '[]');
          browserConsole = JSON.parse(raw) as LumynConsoleEntry[];
        } catch {
          browserConsole = [];
        }
        continue;
      }
      const stored = attachment.path
        ? this.writer.copyAttachment(attachment.path, key, {
            name: attachment.name,
            contentType: attachment.contentType,
          })
        : attachment.body
          ? this.writer.writeAttachment(attachment.body, attachment.name, attachment.contentType, key)
          : undefined;
      if (!stored) continue;
      if (attachment.contentType.startsWith('image/')) screenshots.push(stored);
      else attachments.push(stored);
    }

    const steps: LumynStep[] = [];
    flattenSteps(result.steps, steps, 0, undefined, `${result.retry}.`);

    entry.attempts.push({
      index: result.retry,
      status: result.status === 'skipped' ? 'pending' : normalizeStatus(result.status),
      startedAt: result.startTime.getTime(),
      durationMs: result.duration,
      error: convertError(result.error, this.baseDir),
      steps,
      screenshots,
      attachments: attachments.length > 0 ? attachments : undefined,
      console: browserConsole,
    });
    const runtime = (result as TestResult & { annotations?: Annotation[] }).annotations;
    if (runtime) entry.annotations = runtime;
  }

  private finalStatus(test: TestCase, attempts: LumynAttempt[]): LumynStatus {
    switch (test.outcome()) {
      case 'flaky':
        return 'passed';
      case 'unexpected':
        return 'failed';
      case 'skipped':
        // Never ran (e.g. stopped by maxFailures) vs. explicitly skipped with test.skip().
        return attempts.length === 0 ? 'skipped' : 'pending';
      default:
        return attempts[attempts.length - 1]?.status === 'pending' ? 'pending' : 'passed';
    }
  }

  private toLumynTest(spec: SpecBucket, { test, attempts, annotations }: TestEntry): LumynTest {
    const titlePath = titlePathOf(test);
    attempts.sort((a, b) => a.index - b.index);
    const status = this.finalStatus(test, attempts);
    return {
      id: stableId(spec.file, spec.project ?? '', ...titlePath),
      title: test.title,
      titlePath,
      fullTitle: titlePath.join(' › '),
      status,
      flaky: test.outcome() === 'flaky',
      durationMs: attempts.reduce((sum, a) => sum + a.durationMs, 0),
      tags: [...new Set([...test.tags.map((t) => t.replace(/^@/, '')), ...extractTags(...titlePath)])],
      attempts,
      location: { file: spec.file, line: test.location.line, column: test.location.column },
      ...metaFromAnnotations([...test.annotations, ...annotations]),
    };
  }

  onEnd(result: FullResult): void {
    if (!this.writer) return;

    // Tests that never ran (interrupted run, maxFailures…) still belong in the report.
    for (const test of this.root?.allTests() ?? []) this.bucketOf(test);

    const projects = new Set([...this.specs.values()].map((s) => s.project));
    for (const spec of this.specs.values()) {
      // Workers finish in any order: list tests as they appear in the file.
      const tests = [...spec.tests.values()]
        .sort((a, b) => a.test.location.line - b.test.location.line || a.test.location.column - b.test.location.column)
        .map((entry) => this.toLumynTest(spec, entry));
      const allAttempts = tests.flatMap((t) => t.attempts);
      const start = Math.min(...allAttempts.map((a) => a.startedAt));
      const end = Math.max(...allAttempts.map((a) => a.startedAt + a.durationMs));
      const startedAt = Number.isFinite(start) ? start : this.startedAt;
      const specResult: LumynSpecResult = {
        schemaVersion: SCHEMA_VERSION,
        id: stableId(spec.file, spec.project ?? ''),
        runId: this.runId,
        relativePath: spec.file,
        name: spec.file.split('/').pop() ?? spec.file,
        // Only worth showing when the suite runs in several projects (browsers).
        project: projects.size > 1 || spec.project ? spec.project : undefined,
        startedAt,
        durationMs: Number.isFinite(end) ? end - startedAt : 0,
        tests,
      };
      this.writer.writeSpec(specResult);
    }

    // Only the projects that actually ran (`--project=webkit` runs one of several configured projects).
    const ran = new Set([...this.specs.values()].map((s) => s.project));
    const browsers = new Set(
      (this.config?.projects ?? [])
        .filter((p) => ran.has(p.name || undefined))
        .map((p) => {
          const use = p.use as { browserName?: string; channel?: string; defaultBrowserType?: string };
          return use.channel ?? use.browserName ?? use.defaultBrowserType ?? 'chromium';
        }),
    );
    this.writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId: this.runId,
      title: this.options.reportTitle,
      startedAt: result.startTime.getTime(),
      finishedAt: result.startTime.getTime() + result.duration,
      environment: {
        framework: { name: 'playwright', version: this.config?.version },
        browser: browsers.size === 1 ? { name: [...browsers][0] } : undefined,
        os: { name: os.platform(), version: os.release() },
        node: process.version,
        baseUrl: (this.config?.projects[0]?.use as { baseURL?: string } | undefined)?.baseURL,
        ci: detectCi(),
        custom: this.options.environment,
      },
    });

    if (this.options.generateReport === false) return;
    generateReportSafely({
      resultsDir: this.writer.resultsDir,
      outDir: this.reportDir,
      title: this.options.reportTitle,
      generator: { name: 'playwright-lumyn-reporter', version: adapterVersion() },
    });
  }
}

function adapterVersion(): string {
  try {
    return JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export { LumynReporter };
