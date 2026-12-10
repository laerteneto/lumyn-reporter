/**
 * Lumyn: Jest adapter. Register it in your Jest config:
 *
 *   reporters: ['default', ['@lumyn/jest', { reportTitle: 'My App Unit Tests' }]],
 *   testLocationInResults: true, // optional: shows the line of each test
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { join, relative, resolve } from 'node:path';
import type { AggregatedResult, AssertionResult, Test, TestResult } from '@jest/test-result';
import type { Config } from '@jest/types';
import {
  SCHEMA_VERSION,
  ResultsWriter,
  codeFrameFromSource,
  collectRuntimeEvents,
  detectCi,
  extractTags,
  generateReportSafely,
  locationInStack,
  resolveHistoryOptions,
  resolveQuarantineOption,
  stableId,
  stripAnsi,
  toPosix,
  type LumynAttempt,
  type LumynGateOptions,
  type LumynHistoryOptions,
  type LumynError,
  type LumynRuntimeEvent,
  type LumynSpecResult,
  type LumynStatus,
  type LumynTest,
} from '@lumyn/core';
import { RUNTIME_DIR_ENV, type RuntimeLine } from './shared';

export interface LumynJestOptions {
  /** Where raw results are written, relative to Jest's rootDir. Default: `lumyn-results`. */
  resultsDir?: string;
  /** Where the HTML report is generated, relative to Jest's rootDir. Default: `lumyn-report`. */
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
const truncate = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text);

function adapterVersion(): string {
  try {
    return JSON.parse(readFileSync(resolve(__dirname, '..', 'package.json'), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function jestVersion(rootDir: string): string | undefined {
  try {
    return createRequire(join(rootDir, 'package.json'))('jest/package.json').version;
  } catch {
    return undefined;
  }
}

function mapStatus(status: AssertionResult['status']): LumynStatus {
  if (status === 'passed' || status === 'failed') return status;
  // it.skip / it.todo / disabled: skipped on purpose.
  return status === 'focused' ? 'skipped' : 'pending';
}

/** Turns a Jest failure message (`Error: …\n    at …`) into a Lumyn error with a code frame from the test file. */
export function parseJestFailure(text: string, testPath: string, rootDir: string): LumynError {
  const clean = stripAnsi(text);
  const lines = clean.split('\n');
  const stackStart = lines.findIndex((line) => /^\s+at /.test(line));
  const head = (stackStart === -1 ? lines : lines.slice(0, stackStart)).join('\n').trim();
  const match = /^(\w*Error|\w*Exception):\s*/.exec(head);
  const location = locationInStack(clean, testPath);
  return {
    name: match?.[1] ?? 'Error',
    message: truncate(match ? head.slice(match[0].length) : head),
    stack: stackStart === -1 ? undefined : truncate(clean),
    codeFrame: location ? codeFrameFromSource(testPath, location.line, location.column, { rootDir }) : undefined,
  };
}

export default class LumynJestReporter {
  private readonly options: LumynJestOptions;
  private readonly rootDir: string;
  private readonly writer: ResultsWriter;
  private readonly runtimeDir: string;
  private runId = randomUUID();
  private startedAt = Date.now();

  constructor(globalConfig: Config.GlobalConfig, options: LumynJestOptions = {}) {
    this.options = options ?? {};
    this.rootDir = globalConfig.rootDir;
    this.writer = new ResultsWriter(resolve(this.rootDir, this.options.resultsDir ?? 'lumyn-results'));
    // Workers inherit the environment of the main process, so the runtime API finds this folder.
    // Created here with a random name, for this user only: on a machine shared with other users, a name that can
    // be guessed in the temporary folder could be prepared by someone else.
    this.runtimeDir = mkdtempSync(join(os.tmpdir(), 'lumyn-jest-'));
    process.env[RUNTIME_DIR_ENV] = this.runtimeDir;
  }

  onRunStart(): void {
    this.runId = randomUUID();
    this.startedAt = Date.now();
    this.writer.prepare(this.options.cleanResults !== false);
    mkdirSync(this.runtimeDir, { recursive: true });
  }

  /** Runtime events of one test file, grouped by test name and split per attempt. */
  private readRuntime(testPath: string): Map<string, LumynRuntimeEvent[][]> {
    const byTest = new Map<string, LumynRuntimeEvent[][]>();
    if (!existsSync(this.runtimeDir)) return byTest;
    for (const file of readdirSync(this.runtimeDir)) {
      for (const raw of readFileSync(join(this.runtimeDir, file), 'utf8').split('\n')) {
        if (!raw) continue;
        let line: RuntimeLine;
        try {
          line = JSON.parse(raw) as RuntimeLine;
        } catch {
          continue;
        }
        if (line.testPath !== testPath) continue;
        const groups = byTest.get(line.testName) ?? [];
        byTest.set(line.testName, groups);
        if (line.kind === 'start' || groups.length === 0) groups.push([]);
        if (line.kind === 'event') groups[groups.length - 1].push(line.event);
      }
    }
    return byTest;
  }

  private toLumynTest(
    result: AssertionResult,
    testPath: string,
    scope: string,
    fileStart: number,
    runtime: Map<string, LumynRuntimeEvent[][]>,
  ): LumynTest {
    const titlePath = [...result.ancestorTitles, result.title];
    const relativePath = toPosix(relative(this.rootDir, testPath));
    const status = mapStatus(result.status);
    const ran = status === 'passed' || status === 'failed';
    const retries = result.retryReasons ?? [];
    const count = ran ? Math.max(result.invocations ?? 1, retries.length + 1) : 0;
    const startedAt = result.startAt ?? fileStart;

    // Attempts that ran before the final one only left their failure message.
    const groups = (runtime.get(result.fullName) ?? []).slice(-count);
    const attempts: LumynAttempt[] = [];
    for (let index = 0; index < count; index++) {
      const final = index === count - 1;
      const events = groups[index - (count - groups.length)] ?? [];
      const collected = collectRuntimeEvents(events);
      const failure = final ? result.failureMessages[0] : retries[index];
      const attachments = collected.attachments.map((a) =>
        this.writer.writeAttachment(a.content, a.name, a.contentType, scope),
      );
      attempts.push({
        index,
        status: final ? status : 'failed',
        startedAt,
        durationMs: final ? (result.duration ?? 0) : 0,
        error: failure ? parseJestFailure(failure, testPath, this.rootDir) : undefined,
        steps: collected.steps,
        screenshots: [],
        attachments: attachments.length > 0 ? attachments : undefined,
      });
    }

    const meta = collectRuntimeEvents((runtime.get(result.fullName) ?? []).flat()).meta;
    const errorLocation = attempts.find((a) => a.error?.codeFrame)?.error?.codeFrame;
    return {
      id: stableId(relativePath, scope, ...titlePath),
      title: result.title,
      titlePath,
      fullTitle: titlePath.join(' › '),
      status,
      // Passed after more than one run. (`retryReasons` only exists with `retryTimes(n, { logErrorsBeforeRetry: true })`.)
      flaky: status === 'passed' && count > 1,
      durationMs: attempts.reduce((sum, a) => sum + a.durationMs, 0),
      tags: extractTags(...titlePath),
      attempts,
      location: result.location
        ? { file: relativePath, line: result.location.line, column: result.location.column }
        : { file: relativePath, line: errorLocation?.line },
      ...meta,
    };
  }

  onTestFileResult(test: Test, testResult: TestResult): void {
    const testPath = testResult.testFilePath;
    const relativePath = toPosix(relative(this.rootDir, testPath));
    const project = test.context.config.displayName?.name;
    const scope = `${relativePath}\u0000${project ?? ''}`;
    const runtime = this.readRuntime(testPath);
    const tests = testResult.testResults.map((result) =>
      this.toLumynTest(result, testPath, scope, testResult.perfStats.start, runtime),
    );
    const spec: LumynSpecResult = {
      schemaVersion: SCHEMA_VERSION,
      id: stableId(relativePath, project ?? ''),
      runId: this.runId,
      relativePath,
      name: relativePath.split('/').pop() ?? relativePath,
      project,
      startedAt: testResult.perfStats.start,
      durationMs: testResult.perfStats.runtime ?? testResult.perfStats.end - testResult.perfStats.start,
      tests,
      // The file could not run at all (syntax error, failing import…).
      error: testResult.testExecError ? stripAnsi(testResult.testExecError.message) : undefined,
    };
    this.writer.writeSpec(spec);
  }

  onRunComplete(_contexts: unknown, results: AggregatedResult): void {
    this.writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId: this.runId,
      title: this.options.reportTitle,
      startedAt: results.startTime || this.startedAt,
      finishedAt: Date.now(),
      environment: {
        framework: { name: 'jest', version: jestVersion(this.rootDir) },
        os: { name: os.platform(), version: os.release() },
        node: process.version,
        ci: detectCi(),
        custom: this.options.environment,
      },
    });
    rmSync(this.runtimeDir, { recursive: true, force: true });

    if (this.options.generateReport === false) return;
    generateReportSafely({
      resultsDir: this.writer.resultsDir,
      outDir: resolve(this.rootDir, this.options.reportDir ?? 'lumyn-report'),
      title: this.options.reportTitle,
      generator: { name: '@lumyn/jest', version: adapterVersion() },
      history: resolveHistoryOptions(this.options.history, this.rootDir),
      gates: this.options.gates,
      quarantine: resolveQuarantineOption(this.options.quarantine, this.rootDir),
    });
  }

  getLastError(): Error | undefined {
    return undefined;
  }
}

export { LumynJestReporter };
