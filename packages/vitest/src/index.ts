/**
 * Lumyn: Vitest adapter. Register it in `vitest.config.ts`:
 *
 *   export default defineConfig({
 *     test: {
 *       reporters: ['default', ['@lumyn/vitest', { reportTitle: 'My App Unit Tests' }]],
 *     },
 *   });
 */
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { Reporter, TestCase, TestModule, TestRunEndReason, Vitest } from 'vitest/node';
import {
  SCHEMA_VERSION,
  ResultsWriter,
  codeFrameFromSource,
  collectRuntimeEvents,
  detectCi,
  extractTags,
  generateReportSafely,
  mergeMeta,
  metaFromAnnotations,
  resolveHistoryOptions,
  resolveQuarantineOption,
  stableId,
  stripAnsi,
  toPosix,
  type LumynAttachment,
  type LumynAttempt,
  type LumynGateOptions,
  type LumynHistoryOptions,
  type LumynConsoleEntry,
  type LumynError,
  type LumynSpecResult,
  type LumynStatus,
  type LumynTest,
} from '@lumyn/core';
import { META_KEY, type LumynTaskMeta } from './shared';

export interface LumynVitestOptions {
  /** Where raw results are written, relative to the Vitest root. Default: `lumyn-results`. */
  resultsDir?: string;
  /** Where the HTML report is generated, relative to the Vitest root. Default: `lumyn-report`. */
  reportDir?: string;
  /** Title shown in the report. Default: `Lumyn Test Report`. */
  reportTitle?: string;
  /** Delete previous results when the run starts. Default: `true`. */
  cleanResults?: boolean;
  /** Generate the HTML report when the run ends. Default: `true`. */
  generateReport?: boolean;
  /** Extra environment information shown in the report, e.g. `{ 'App version': '2.4.1' }`. */
  environment?: Record<string, string>;
  /**
   * History between runs (trends, flaky score, "since last run"). Default: a local file, `.lumyn/history.json`.
   * In CI keep that folder between runs or choose a storage; `false` turns history off.
   */
  history?: LumynHistoryOptions | false;
  /**
   * Rules of the traffic light shown at the top of the report (ready for release, release with care, not ready):
   * health score thresholds and the severities whose failure blocks a release. `false` hides the traffic light.
   * Use `npx lumyn gate` in CI to fail the build when it is red.
   */
  gates?: LumynGateOptions | false;
  /**
   * Tests in quarantine: they still run and show in the report, but their failures don't count in the health score
   * or the traffic light. Path of the quarantine file (default: `lumyn.quarantine.json` in the project root, when it
   * exists); `false` ignores the file.
   */
  quarantine?: string | false;
}

const MAX_TEXT = 10_000;
const MAX_CONSOLE = 300;
const truncate = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text);

interface VitestError {
  name?: string;
  message?: string;
  stack?: string;
  stacks?: Array<{ file: string; line: number; column: number }>;
  diff?: string;
}

function adapterVersion(): string {
  try {
    return JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** Suites + test name, without the file. */
function titlePathOf(testCase: TestCase): string[] {
  const titles = [testCase.name];
  let parent = testCase.parent;
  while (parent.type === 'suite') {
    titles.unshift(parent.name);
    parent = parent.parent;
  }
  return titles;
}

export default class LumynVitestReporter implements Reporter {
  private readonly options: LumynVitestOptions;
  private vitest?: Vitest;
  private writer?: ResultsWriter;
  private root = process.cwd();
  private runId = randomUUID();
  private startedAt = Date.now();

  constructor(options: LumynVitestOptions = {}) {
    this.options = options;
  }

  onInit(vitest: Vitest): void {
    this.vitest = vitest;
    // Lets the report show the line of each test (Vitest only records it when asked).
    (vitest.config as { includeTaskLocation?: boolean }).includeTaskLocation = true;
    this.root = vitest.config.root;
    this.writer = new ResultsWriter(resolve(this.root, this.options.resultsDir ?? 'lumyn-results'));
  }

  onTestRunStart(): void {
    this.runId = randomUUID();
    this.startedAt = Date.now();
    this.writer?.prepare(this.options.cleanResults !== false);
  }

  private convertError(error: VitestError | undefined, moduleFile: string): LumynError | undefined {
    if (!error) return undefined;
    const message = stripAnsi(error.message ?? 'Error');
    const diff = error.diff ? `\n\n${stripAnsi(error.diff)}` : '';
    // The first stack frame inside the test file is the line that failed.
    const frame = error.stacks?.find((s) => toPosix(s.file) === toPosix(moduleFile)) ?? error.stacks?.[0];
    return {
      name: error.name ?? 'Error',
      message: truncate(`${message}${diff}`),
      stack: error.stack ? truncate(stripAnsi(error.stack)) : undefined,
      codeFrame: frame ? codeFrameFromSource(frame.file, frame.line, frame.column, { rootDir: this.root }) : undefined,
    };
  }

  private toLumynTest(testCase: TestCase, file: string, scope: string): LumynTest {
    const titlePath = titlePathOf(testCase);
    const writer = this.writer!;
    const result = testCase.result();
    const diagnostic = testCase.diagnostic();
    const stored = (testCase.meta() as Record<string, unknown>)[META_KEY] as LumynTaskMeta | undefined;
    const events = stored?.events ?? [];

    // Annotations: metadata types (severity, owner…) plus any attachment they carry.
    const annotations = testCase.annotations();
    const annotationAttachments: LumynAttachment[] = [];
    for (const annotation of annotations) {
      const attachment = annotation.attachment;
      if (!attachment) continue;
      const name = annotation.message || annotation.type;
      const contentType = attachment.contentType ?? 'application/octet-stream';
      const stored = attachment.path
        ? writer.copyAttachment(attachment.path, scope, { name, contentType })
        : attachment.body !== undefined
          ? writer.writeAttachment(
              typeof attachment.body === 'string'
                ? Buffer.from(attachment.body, attachment.bodyEncoding === 'base64' ? 'base64' : 'utf8')
                : Buffer.from(attachment.body),
              name,
              contentType,
              scope,
            )
          : undefined;
      if (stored) annotationAttachments.push(stored);
    }

    const attempts: LumynAttempt[] = testCase.attempts().map((attempt) => {
      const runtime = collectRuntimeEvents(events.filter((e) => e.retry === attempt.retryIndex));
      const attachments = runtime.attachments.map((a) =>
        writer.writeAttachment(a.content, a.name, a.contentType, scope),
      );
      return {
        index: attempt.retryIndex,
        status: attempt.state,
        startedAt: attempt.startTime,
        durationMs: attempt.duration,
        error: this.convertError(attempt.errors?.[0] as VitestError | undefined, file),
        steps: runtime.steps,
        screenshots: [],
        attachments: attachments.length > 0 ? attachments : undefined,
      };
    });

    const last = attempts[attempts.length - 1];
    if (last) {
      // Vitest reports the console per test (millisecond timestamps). Give each line to the attempt that was running
      // when it was printed; when several attempts ran within the same millisecond, keep it on the final attempt.
      for (const log of testCase.logs().slice(0, MAX_CONSOLE)) {
        const candidates = attempts.filter(
          (a) => Math.floor(a.startedAt) <= log.time && log.time <= Math.ceil(a.startedAt + a.durationMs),
        );
        const owner = candidates.length === 1 ? candidates[0] : last;
        (owner.console ??= []).push({
          level: log.type === 'stderr' ? 'error' : 'log',
          source: 'app',
          message: truncate(log.content.trimEnd(), 2000),
          timestamp: log.time,
        } satisfies LumynConsoleEntry);
      }
      if (annotationAttachments.length > 0) last.attachments = [...(last.attachments ?? []), ...annotationAttachments];
    }

    const mode = testCase.options.mode;
    const status: LumynStatus =
      result.state === 'passed' || result.state === 'failed'
        ? result.state
        : mode === 'skip' || mode === 'todo'
          ? 'pending'
          : 'skipped';

    const meta = mergeMeta(
      metaFromAnnotations(annotations.map((a) => ({ type: a.type, description: a.message }))),
      collectRuntimeEvents(events).meta,
    );

    return {
      id: stableId(relativeFile(this.root, file), scope, ...titlePath),
      title: testCase.name,
      titlePath,
      fullTitle: titlePath.join(' › '),
      status,
      flaky: diagnostic?.flaky ?? false,
      durationMs: attempts.reduce((sum, a) => sum + a.durationMs, 0) || (diagnostic?.duration ?? 0),
      tags: [...new Set([...testCase.tags.map((t) => t.replace(/^@/, '')), ...extractTags(...titlePath)])],
      attempts,
      location: testCase.location
        ? { file: relativeFile(this.root, file), line: testCase.location.line, column: testCase.location.column }
        : { file: relativeFile(this.root, file) },
      ...meta,
    };
  }

  private toSpec(testModule: TestModule, multipleProjects: boolean): LumynSpecResult {
    const file = testModule.moduleId;
    const relativePath = relativeFile(this.root, file);
    const project = multipleProjects ? testModule.project.name || undefined : undefined;
    const scope = `${relativePath}\u0000${project ?? ''}`;
    const tests = [...testModule.children.allTests()].map((testCase) => this.toLumynTest(testCase, file, scope));
    const diagnostic = testModule.diagnostic();
    const starts = tests.flatMap((t) => t.attempts.map((a) => a.startedAt)).filter((s) => s > 0);
    const errors = testModule.errors();
    return {
      schemaVersion: SCHEMA_VERSION,
      id: stableId(relativePath, project ?? ''),
      runId: this.runId,
      relativePath,
      name: relativePath.split('/').pop() ?? relativePath,
      project,
      startedAt: starts.length > 0 ? Math.min(...starts) : this.startedAt,
      durationMs: diagnostic.duration,
      tests,
      // A module that failed to load (syntax error, failing import…) has errors but no tests.
      error: errors.length > 0 ? errors.map((e) => stripAnsi(e.message)).join('\n') : undefined,
    };
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>, _errors: unknown, reason: TestRunEndReason): void {
    const writer = this.writer;
    if (!writer) return;
    const projects = new Set(testModules.map((m) => m.project.name));
    for (const testModule of testModules) writer.writeSpec(this.toSpec(testModule, projects.size > 1));

    writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId: this.runId,
      title: this.options.reportTitle,
      startedAt: this.startedAt,
      finishedAt: Date.now(),
      environment: {
        framework: { name: 'vitest', version: this.vitest?.version },
        os: { name: os.platform(), version: os.release() },
        node: process.version,
        ci: detectCi(),
        custom: this.options.environment,
      },
    });

    if (this.options.generateReport === false || reason === 'interrupted') return;
    generateReportSafely({
      resultsDir: writer.resultsDir,
      outDir: resolve(this.root, this.options.reportDir ?? 'lumyn-report'),
      title: this.options.reportTitle,
      generator: { name: '@lumyn/vitest', version: adapterVersion() },
      history: resolveHistoryOptions(this.options.history, this.root),
      gates: this.options.gates,
      quarantine: resolveQuarantineOption(this.options.quarantine, this.root),
    });
  }
}

function relativeFile(root: string, file: string): string {
  return toPosix(relative(root, file));
}

export { LumynVitestReporter };
