import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  SCHEMA_VERSION,
  type LumynEnvironment,
  type LumynReport,
  type LumynRunInfo,
  type LumynSpecResult,
} from '@lumyn/schema';
import { categorizeFailure } from './categories.js';
import { groupFailures } from './grouping.js';
import {
  HISTORY_DOCS_URL,
  analyzeHistory,
  historyRunFromReport,
  loadHistory,
  saveHistory,
  updateHistory,
  type LumynHistoryOptions,
} from './history.js';
import { detectCi } from './writer.js';
import { stableId } from './ids.js';
import { computeStats } from './stats.js';

export const DATA_PLACEHOLDER = '__LUMYN_DATA__';

/** Version of the `lumyn` package. */
export function lumynVersion(): string {
  try {
    return JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** Path of the built report UI shipped inside the `lumyn` package. */
export function templatePath(): string {
  return join(__dirname, 'report-template.html');
}

export interface LoadedResults {
  runs: LumynRunInfo[];
  specs: LumynSpecResult[];
}

function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

/**
 * Combines results of the same spec reported by different machines (e.g. Playwright shards that split one
 * file). Tests are merged by id; when the same test appears twice, the most recent run wins.
 */
export function mergeSpecs(
  specs: LumynSpecResult[],
  keyOf: (spec: LumynSpecResult) => string = (spec) => spec.id,
): LumynSpecResult[] {
  const byId = new Map<string, LumynSpecResult>();
  for (const spec of specs) {
    const key = keyOf(spec);
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, { ...spec, tests: [...spec.tests] });
      continue;
    }
    const tests = new Map(existing.tests.map((t) => [t.id, t]));
    for (const test of spec.tests) {
      const previous = tests.get(test.id);
      const start = (t: typeof test) => t.attempts[0]?.startedAt ?? 0;
      if (!previous || start(test) >= start(previous)) tests.set(test.id, test);
    }
    const startedAt = Math.min(existing.startedAt, spec.startedAt);
    const end = Math.max(existing.startedAt + existing.durationMs, spec.startedAt + spec.durationMs);
    byId.set(key, {
      ...existing,
      startedAt,
      durationMs: end - startedAt,
      tests: [...tests.values()],
      video: existing.video ?? spec.video,
      error: existing.error ?? spec.error,
    });
  }
  return [...byId.values()];
}

/**
 * Reads every run/spec file in one or more results directories — e.g. one folder per CI machine,
 * or results from different frameworks — and merges them.
 */
export function loadResults(resultsDirs: string | string[]): LoadedResults {
  const runs: LumynRunInfo[] = [];
  const specs: LumynSpecResult[] = [];
  for (const dir of Array.isArray(resultsDirs) ? resultsDirs : [resultsDirs]) {
    if (!existsSync(dir)) throw new Error(`Lumyn: results directory not found: ${dir}`);
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      if (file.startsWith('run-')) {
        const run = readJson<LumynRunInfo>(join(dir, file));
        if (run) runs.push(run);
      } else if (file.startsWith('spec-')) {
        const spec = readJson<LumynSpecResult>(join(dir, file));
        if (spec) specs.push(spec);
      }
    }
  }
  // Specs are merged across machines of the same framework only: a Jest and a Vitest file can share a path.
  const frameworkOf = new Map(runs.map((run) => [run.runId, run.environment.framework.name]));
  const framework = (spec: LumynSpecResult) => frameworkOf.get(spec.runId) ?? '';
  let merged = mergeSpecs(specs, (spec) => `${spec.id}\u0000${framework(spec)}`);

  // Mixed frameworks: label each spec with its framework so same-named files stay distinguishable.
  if (new Set(merged.map(framework)).size > 1) {
    merged = merged.map((spec) => {
      const name = framework(spec);
      if (!name) return spec;
      return {
        ...spec,
        id: stableId(spec.id, name),
        project: spec.project ? `${name} · ${spec.project}` : name,
        tests: spec.tests.map((test) => ({ ...test, id: stableId(test.id, name) })),
      };
    });
  }
  merged.sort(
    (a, b) => a.relativePath.localeCompare(b.relativePath) || (a.project ?? '').localeCompare(b.project ?? ''),
  );
  return { runs, specs: merged };
}

export interface BuildReportOptions {
  title?: string;
  generator?: { name: string; version: string };
}

/** Custom environment values from several runs; a key with different values lists them all. */
function mergeCustom(maps: Array<Record<string, string> | undefined>): Record<string, string> | undefined {
  const values = new Map<string, Set<string>>();
  for (const map of maps) {
    for (const [key, value] of Object.entries(map ?? {})) {
      values.set(key, (values.get(key) ?? new Set<string>()).add(String(value)));
    }
  }
  if (values.size === 0) return undefined;
  return Object.fromEntries([...values].map(([key, set]) => [key, [...set].join(' / ')]));
}

/** Environment of the report: shared values are kept, values that differ between runs are dropped. */
function mergeEnvironment(runs: LumynRunInfo[]): LumynEnvironment {
  if (runs.length === 0) return { framework: { name: 'unknown' } };
  const [first, ...rest] = runs.map((r) => r.environment);
  if (rest.length === 0) return first;
  const same = <T>(pick: (e: LumynEnvironment) => T) =>
    rest.every((e) => JSON.stringify(pick(e)) === JSON.stringify(pick(first)));
  const frameworks = [...new Set(runs.map((r) => r.environment.framework.name))];
  return {
    framework: same((e) => e.framework) ? first.framework : { name: frameworks.join(' + ') },
    browser: same((e) => e.browser) ? first.browser : undefined,
    os: same((e) => e.os) ? first.os : undefined,
    node: same((e) => e.node) ? first.node : undefined,
    baseUrl: same((e) => e.baseUrl) ? first.baseUrl : undefined,
    ci: first.ci,
    custom: mergeCustom(runs.map((r) => r.environment.custom)),
  };
}

/**
 * Time during which tests were actually running: the union of the run intervals. Parallel machines overlap (counted
 * once); runs made at different times add up (the gap between them is not counted).
 */
export function activeDuration(intervals: Array<[number, number]>): number {
  const sorted = intervals.filter(([start, end]) => end >= start && start > 0).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let current: [number, number] | undefined;
  for (const [start, end] of sorted) {
    if (current && start <= current[1]) current[1] = Math.max(current[1], end);
    else {
      if (current) total += current[1] - current[0];
      current = [start, end];
    }
  }
  return total + (current ? current[1] - current[0] : 0);
}

export function buildReport({ runs, specs }: LoadedResults, options: BuildReportOptions = {}): LumynReport {
  const startedAt = Math.min(...runs.map((r) => r.startedAt), ...specs.map((s) => s.startedAt));
  const finishedAt = Math.max(...runs.map((r) => r.finishedAt), ...specs.map((s) => s.startedAt + s.durationMs));
  const safeStart = Number.isFinite(startedAt) ? startedAt : Date.now();
  const safeEnd = Number.isFinite(finishedAt) ? finishedAt : safeStart;

  const reportSpecs = specs.map((spec) => {
    const tests = spec.tests.map((test) => ({
      ...test,
      attempts: test.attempts.map((attempt) =>
        attempt.error ? { ...attempt, category: attempt.category ?? categorizeFailure(attempt.error) } : attempt,
      ),
    }));
    return { ...spec, tests, stats: computeStats(tests, spec.durationMs) };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    generator: options.generator ?? { name: 'lumyn', version: lumynVersion() },
    title: options.title ?? runs.find((r) => r.title)?.title ?? 'Lumyn Test Report',
    generatedAt: Date.now(),
    startedAt: safeStart,
    finishedAt: safeEnd,
    environment: mergeEnvironment(runs),
    stats: computeStats(
      reportSpecs.flatMap((s) => s.tests),
      runs.length > 0
        ? activeDuration(runs.map((r) => [r.startedAt, r.finishedAt]))
        : activeDuration(specs.map((s) => [s.startedAt, s.startedAt + s.durationMs])) || safeEnd - safeStart,
    ),
    specs: reportSpecs,
    failureGroups: groupFailures(reportSpecs),
  };
}

/** Serializes data so it can live inside a `<script type="application/json">` tag. */
export function serializeForHtml(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface WriteReportOptions extends BuildReportOptions {
  /** One or more results directories (e.g. one per CI machine). */
  resultsDir: string | string[];
  outDir: string;
  /** Contents of the report UI (single HTML file containing {@link DATA_PLACEHOLDER}). Default: the built-in UI. */
  templateHtml?: string;
  /**
   * History between runs: trends, flaky score, "since last run". Adapters turn it on by default with a local file
   * (`.lumyn/history.json` in the project); `false` turns it off. `path` is required here.
   */
  history?: (LumynHistoryOptions & { path: string }) | false;
}

let warnedAboutCiHistory = false;

/** Reads, compares and updates the history; returns the history section of the report. */
function applyHistory(
  report: LumynReport,
  runIds: string[],
  options: LumynHistoryOptions & { path: string },
  outDir: string,
) {
  const current = historyRunFromReport(report, runIds);
  const previous = loadHistory(options.path);
  const section = analyzeHistory(previous?.runs ?? [], current);
  const updated = updateHistory(previous, current, options.maxRuns);
  saveHistory(options.path, updated);
  // A copy next to the report, so publishing the report folder also publishes its history.
  writeFileSync(join(outDir, 'history.json'), JSON.stringify(updated));

  if (!options.storage && detectCi() && !warnedAboutCiHistory) {
    warnedAboutCiHistory = true;
    console.warn(
      `[lumyn] History is kept in ${relative(process.cwd(), options.path) || options.path}, which is lost when this ` +
        `CI job ends. Keep that folder between runs (e.g. a CI cache) or choose a storage — see ${HISTORY_DOCS_URL}`,
    );
  }
  return section;
}

/** Builds the report and writes `index.html`, `report.json` and the attachments to `outDir`. */
export function writeReport(options: WriteReportOptions): { report: LumynReport; indexFile: string } {
  const loaded = loadResults(options.resultsDir);
  const report = buildReport(loaded, options);
  mkdirSync(options.outDir, { recursive: true });
  if (options.history) {
    const runIds = loaded.runs.map((run) => run.runId);
    report.history = applyHistory(
      report,
      runIds.length > 0 ? runIds : [stableId(...loaded.specs.map((s) => s.runId))],
      options.history,
      options.outDir,
    );
  }

  // Only remove what Lumyn owns: outDir may be a folder with other content.
  rmSync(join(options.outDir, 'attachments'), { recursive: true, force: true });
  // Attachment file names are unique per writer, so folders from several machines can be merged safely.
  for (const dir of Array.isArray(options.resultsDir) ? options.resultsDir : [options.resultsDir]) {
    const attachments = join(dir, 'attachments');
    if (existsSync(attachments)) {
      cpSync(attachments, join(options.outDir, 'attachments'), { recursive: true });
    }
  }

  const templateHtml = options.templateHtml ?? readFileSync(templatePath(), 'utf8');
  if (!templateHtml.includes(DATA_PLACEHOLDER)) {
    throw new Error('Lumyn: report template is missing the data placeholder');
  }
  const html = templateHtml.replace(DATA_PLACEHOLDER, () => serializeForHtml(report));
  const indexFile = join(options.outDir, 'index.html');
  writeFileSync(indexFile, html);
  writeFileSync(join(options.outDir, 'report.json'), JSON.stringify(report, null, 2));
  return { report, indexFile };
}

/**
 * Used by adapters at the end of a run: generates the report and prints where it is.
 * Never throws — a reporting problem must not fail the test run.
 */
export function generateReportSafely(options: WriteReportOptions): LumynReport | undefined {
  try {
    const { report, indexFile } = writeReport(options);
    const shown = relative(process.cwd(), indexFile) || indexFile;
    console.log(`\n  ✦ Lumyn report: ${shown}\n`);
    return report;
  } catch (error) {
    console.warn('[lumyn] Failed to generate the report:', error);
    return undefined;
  }
}
