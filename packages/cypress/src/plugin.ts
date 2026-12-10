/**
 * Lumyn, Node side. Register it in your Cypress config:
 *
 *   import { defineConfig } from 'cypress'
 *   import lumyn from '@lumyn/cypress'
 *
 *   export default defineConfig({
 *     e2e: {
 *       setupNodeEvents(on, config) {
 *         return lumyn(on, config)
 *       },
 *     },
 *   })
 */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { basename, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import {
  SCHEMA_VERSION,
  ResultsWriter,
  detectCi,
  extractTags,
  generateReportSafely,
  normalizeStatus,
  resolveHistoryOptions,
  resolveQuarantineOption,
  stableId,
  toPosix,
  type LumynAttachment,
  type LumynGateOptions,
  type LumynHistoryOptions,
  type LumynAttempt,
  type LumynReplay,
  type LumynRunInfo,
  type LumynSpecResult,
  type LumynTest,
} from '@lumyn/core';
import {
  PORT_KEY,
  REPLAY_KEY,
  type CollectorMessage,
  type RecordedEvent,
  type ReplayMode,
  type TestEndMessage,
} from './shared/protocol';

export interface LumynOptions {
  /** Where raw results are written. Default: `lumyn-results`. */
  resultsDir?: string;
  /** Where the HTML report is generated. Default: `lumyn-report`. */
  reportDir?: string;
  /** Title shown in the report. Default: `Lumyn Test Report`. */
  reportTitle?: string;
  /** Delete previous results before the run starts. Default: `true`. */
  cleanResults?: boolean;
  /** Generate the HTML report automatically at the end of `cypress run`. Default: `true`. */
  generateReport?: boolean;
  /** Copy the spec video into the report (requires `video: true`). Default: `true`. */
  includeVideo?: boolean;
  /** Extra environment information shown in the report, e.g. `{ 'App version': '2.4.1', Server: 'staging' }`. */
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
  /**
   * Replay: a recording of the page that plays back inside the report, step by step. `on-failure` (default) records
   * every test and keeps the recording of the attempts that failed; `always` keeps them all; `false` records
   * nothing. The recording holds the HTML the page showed (password fields are masked).
   */
  replay?: 'on-failure' | 'always' | false;
}

type PluginOn = Cypress.PluginEvents;
type PluginConfig = Cypress.PluginConfigOptions;

interface CypressTestResult {
  title: string[];
  state: string;
  body?: string;
  displayError?: string | null;
  attempts?: Array<{ state: string }>;
}

interface CypressSpecResults {
  tests?: CypressTestResult[] | null;
  video?: string | null;
  error?: string | null;
  stats?: { startedAt?: string; endedAt?: string; duration?: number };
}

const keyOf = (titlePath: string[]) => titlePath.join('\u0000');

function readPackageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function errorFromDisplay(displayError: string): LumynAttempt['error'] {
  const [firstLine, ...rest] = displayError.split('\n');
  const match = /^(\w*Error):\s*(.*)$/.exec(firstLine);
  return {
    name: match?.[1] ?? 'Error',
    message: match ? [match[2], ...rest].join('\n').trim() : displayError,
    stack: displayError,
  };
}

/** An attempt as the collector keeps it: the recording is written to disk on arrival, only its reference stays. */
type StoredAttempt = TestEndMessage & { recording?: LumynReplay };

/** Collects data sent by the browser side, per spec and per test attempt. */
class Collector {
  /** spec → test key → attempts */
  private specs = new Map<string, Map<string, StoredAttempt[]>>();

  constructor(
    private readonly storeReplay: (
      events: RecordedEvent[],
      spec: string,
      truncated?: boolean,
    ) => LumynReplay | undefined,
  ) {}

  /** spec → test key → attempt → screenshots */
  private screenshots = new Map<string, Map<string, Map<number, LumynAttachment[]>>>();
  /**
   * Screenshots taken since the last finished attempt. Specs and tests run sequentially and Cypress takes
   * the failure screenshot before the attempt ends, so they belong to the next attempt reported by the browser.
   */
  private pendingScreenshots: LumynAttachment[] = [];
  private lastSpec?: string;

  handle(message: CollectorMessage): void {
    const key = keyOf(message.titlePath);
    if (message.type === 'request:update') {
      // A late answer for an attempt already received. It must not touch the screenshots waiting for the next one.
      const sent = this.specs
        .get(message.spec)
        ?.get(key)
        ?.find((m) => m.attempt === message.attempt);
      if (sent?.requests?.[message.index]) sent.requests[message.index] = message.request;
      return;
    }
    this.lastSpec = message.spec;
    const stored: StoredAttempt = message;
    if (message.replay) {
      // A recording can be several megabytes: write it now and let go of the events.
      stored.recording = this.storeReplay(message.replay.events, message.spec, message.replay.truncated);
      stored.replay = undefined;
    }
    if (this.pendingScreenshots.length > 0) {
      const bySpec = this.screenshots.get(message.spec) ?? new Map<string, Map<number, LumynAttachment[]>>();
      this.screenshots.set(message.spec, bySpec);
      const byTest = bySpec.get(key) ?? new Map<number, LumynAttachment[]>();
      bySpec.set(key, byTest);
      byTest.set(message.attempt, [...(byTest.get(message.attempt) ?? []), ...this.pendingScreenshots]);
      this.pendingScreenshots = [];
    }
    const tests = this.specs.get(message.spec) ?? new Map<string, StoredAttempt[]>();
    this.specs.set(message.spec, tests);
    const attempts = tests.get(key) ?? [];
    attempts.push(stored);
    tests.set(key, attempts);
  }

  addScreenshot(attachment: LumynAttachment): void {
    this.pendingScreenshots.push(attachment);
  }

  currentSpec(): string | undefined {
    return this.lastSpec;
  }

  take(spec: string) {
    this.pendingScreenshots = [];
    const tests = this.specs.get(spec) ?? new Map<string, StoredAttempt[]>();
    const screenshots = this.screenshots.get(spec) ?? new Map<string, Map<number, LumynAttachment[]>>();
    this.specs.delete(spec);
    this.screenshots.delete(spec);
    return { tests, screenshots };
  }
}

function startServer(collector: Collector): Promise<{ server: Server; port: number }> {
  const server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method !== 'POST' || req.url !== '/event') {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        collector.handle(JSON.parse(Buffer.concat(chunks).toString('utf8')) as CollectorMessage);
        res.writeHead(204).end();
      } catch (error) {
        console.warn('[lumyn] Invalid message from browser:', error);
        res.writeHead(400).end();
      }
    });
  });
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.unref();
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolvePromise({ server, port });
    });
  });
}

function buildTests(
  specRelative: string,
  results: CypressSpecResults | undefined,
  collected: ReturnType<Collector['take']>,
  writer: ResultsWriter,
): LumynTest[] {
  const seen = new Set<string>();
  const tests: LumynTest[] = [];

  const makeTest = (titlePath: string[], finalState: string | undefined, fallback?: CypressTestResult) => {
    const key = keyOf(titlePath);
    seen.add(key);
    const messages = (collected.tests.get(key) ?? []).sort((a, b) => a.attempt - b.attempt);
    const shots = collected.screenshots.get(key);

    const attempts: LumynAttempt[] = messages.map((m) => ({
      index: m.attempt,
      status: normalizeStatus(m.state),
      startedAt: m.startedAt,
      durationMs: m.durationMs,
      error: m.error,
      steps: m.steps,
      console: m.console,
      requests: m.requests,
      screenshots: shots?.get(m.attempt) ?? [],
      replay: m.recording,
      attachments: m.attachments?.map((a) => writer.writeAttachment(a.content, a.name, a.contentType, specRelative)),
    }));

    // The browser never reports tests that did not run (e.g. skipped after a hook failure).
    if (attempts.length === 0 && fallback?.displayError) {
      attempts.push({
        index: 0,
        status: normalizeStatus(fallback.state),
        startedAt: 0,
        durationMs: 0,
        error: errorFromDisplay(fallback.displayError),
        steps: [],
        console: [],
        screenshots: shots?.get(0) ?? [],
      });
    }

    const last = messages[messages.length - 1];
    const location = messages.find((m) => m.location)?.location;
    const status = normalizeStatus(finalState ?? last?.state);
    const title = titlePath[titlePath.length - 1] ?? '';
    tests.push({
      id: stableId(specRelative, ...titlePath),
      title,
      titlePath,
      fullTitle: titlePath.join(' › '),
      status,
      flaky: status === 'passed' && attempts.some((a) => a.status === 'failed'),
      durationMs: attempts.reduce((sum, a) => sum + a.durationMs, 0),
      tags: extractTags(...titlePath),
      attempts,
      body: last?.body ?? fallback?.body,
      // Metadata from `cy.lumyn()`: the latest attempt that set it wins.
      ...[...messages].reverse().find((m) => m.meta)?.meta,
      location,
    });
  };

  for (const test of results?.tests ?? []) makeTest(test.title, test.state, test);
  // Tests reported by the browser but missing from Cypress results (older Cypress versions).
  for (const [key, messages] of collected.tests) {
    if (!seen.has(key)) makeTest(messages[0].titlePath, undefined);
  }
  return tests;
}

/**
 * Registers Lumyn in `setupNodeEvents`. Returns the (modified) config: return it from `setupNodeEvents`.
 *
 * Note: Cypress keeps a single listener per event. If you also listen to `before:run`, `before:spec`, `after:spec`,
 * `after:run` or `after:screenshot`, wrap `on` with {@link composeOn} first, so your handlers and Lumyn's all run.
 */
export default async function lumyn(
  on: PluginOn,
  config: PluginConfig,
  options: LumynOptions = {},
): Promise<PluginConfig> {
  const projectRoot = config.projectRoot || process.cwd();
  const resultsDir = resolve(projectRoot, options.resultsDir ?? 'lumyn-results');
  const reportDir = resolve(projectRoot, options.reportDir ?? 'lumyn-report');
  const writer = new ResultsWriter(resultsDir);
  const generatorVersion = readPackageVersion();

  const collector = new Collector((events, spec, truncated) => {
    try {
      return writer.writeReplay(events, toPosix(spec), truncated);
    } catch (error) {
      console.warn('[lumyn] Could not save a replay:', error);
      return undefined;
    }
  });
  const { port } = await startServer(collector);

  let runId = randomUUID();
  let runStartedAt = Date.now();

  on('before:run', () => {
    runId = randomUUID();
    runStartedAt = Date.now();
    writer.prepare(options.cleanResults !== false);
  });

  let runningSpec: string | undefined;
  on('before:spec', (spec: Cypress.Spec) => {
    runningSpec = toPosix(spec.relative);
  });

  on('after:screenshot', (details) => {
    const specRelative = runningSpec ?? collector.currentSpec() ?? details.specName ?? 'unknown';
    const attachment = writer.copyAttachment(details.path, specRelative, {
      name: details.name || basename(details.path),
      takenAt: details.takenAt ? new Date(details.takenAt).getTime() : Date.now(),
      width: details.dimensions?.width,
      height: details.dimensions?.height,
    });
    if (attachment) collector.addScreenshot(attachment);
    return undefined as unknown as Cypress.AfterScreenshotReturnObject;
  });

  on('after:spec', (spec: Cypress.Spec, rawResults: unknown) => {
    const results = rawResults as CypressSpecResults | undefined;
    const specRelative = toPosix(spec.relative);
    const collected = collector.take(specRelative);
    const tests = buildTests(specRelative, results, collected, writer);

    const startedAt = results?.stats?.startedAt
      ? new Date(results.stats.startedAt).getTime()
      : Math.min(...tests.flatMap((t) => t.attempts.map((a) => a.startedAt)).filter(Boolean), Date.now());
    const durationMs = results?.stats?.duration ?? tests.reduce((sum, t) => sum + t.durationMs, 0);

    const video: LumynAttachment | undefined =
      options.includeVideo !== false && results?.video ? writer.copyAttachment(results.video, specRelative) : undefined;

    const specResult: LumynSpecResult = {
      schemaVersion: SCHEMA_VERSION,
      id: stableId(specRelative),
      runId,
      relativePath: specRelative,
      name: spec.name ? basename(spec.name) : basename(specRelative),
      startedAt,
      durationMs,
      tests,
      video,
      error: results?.error ?? undefined,
    };
    writer.writeSpec(specResult);
  });

  on('after:run', (rawResults: unknown) => {
    const results = rawResults as Partial<CypressCommandLine.CypressRunResult> | undefined;
    const runInfo: LumynRunInfo = {
      schemaVersion: SCHEMA_VERSION,
      runId,
      title: options.reportTitle,
      startedAt: results?.startedTestsAt ? new Date(results.startedTestsAt).getTime() : runStartedAt,
      finishedAt: results?.endedTestsAt ? new Date(results.endedTestsAt).getTime() : Date.now(),
      environment: {
        framework: { name: 'cypress', version: results?.cypressVersion ?? config.version },
        browser: results?.browserName ? { name: results.browserName, version: results.browserVersion } : undefined,
        os: { name: results?.osName ?? os.platform(), version: results?.osVersion ?? os.release() },
        node: process.version,
        baseUrl: config.baseUrl ?? undefined,
        ci: detectCi(),
        custom: options.environment,
      },
    };
    writer.writeRun(runInfo);

    if (options.generateReport === false) return;
    generateReportSafely({
      resultsDir,
      outDir: reportDir,
      title: options.reportTitle,
      generator: { name: '@lumyn/cypress', version: generatorVersion },
      history: resolveHistoryOptions(options.history, projectRoot),
      gates: options.gates,
      quarantine: resolveQuarantineOption(options.quarantine, projectRoot),
    });
  });

  // Expose the collector port to the browser side (read there with `Cypress.expose()`).
  const exposed = config as PluginConfig & { expose?: Record<string, unknown> };
  const replay: ReplayMode = options.replay === false ? 'off' : (options.replay ?? 'on-failure');
  exposed.expose = { ...exposed.expose, [PORT_KEY]: port, [REPLAY_KEY]: replay };
  return config;
}

export { lumyn };
export { composeOn } from './compose';
