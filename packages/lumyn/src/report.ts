import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import {
  SCHEMA_VERSION,
  failuresMarkdown,
  type LumynEnvironment,
  type LumynGateOptions,
  type LumynHistory,
  type LumynHistoryRun,
  type LumynQuarantineEntry,
  type LumynReport,
  type LumynRunInfo,
  type LumynSpecResult,
} from '@lumyn/schema';
import { analyzeFailures } from './analysis.js';
import { checkPractices } from './practices.js';
import { REPLAY_PLAYER_FILE, replayPlayerPath } from './replay.js';
import { categorizeFailure } from './categories.js';
import { groupFailures } from './grouping.js';
import { readGitHistory, saveGitHistory } from './history-git.js';
import {
  HISTORY_DOCS_URL,
  REPORT_HISTORY_RUNS,
  analyzeHistory,
  historyRunFromReport,
  loadHistory,
  saveHistory,
  updateHistory,
  type LumynHistoryOptions,
} from './history.js';
import { detectCi } from './writer.js';
import { stableId } from './ids.js';
import { evaluateQuality } from './quality.js';
import { applyQuarantine, loadQuarantine } from './quarantine.js';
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

/** Written by a newer Lumyn: the shape may be one this version does not know, so the file is left alone. */
function isNewerSchema(data: { schemaVersion?: unknown } | undefined): boolean {
  return typeof data?.schemaVersion === 'number' && data.schemaVersion > SCHEMA_VERSION;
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
 * Reads every run/spec file in one or more results directories (e.g. one folder per CI machine,
 * or results from different frameworks) and merges them.
 */
export function loadResults(resultsDirs: string | string[]): LoadedResults {
  const runs: LumynRunInfo[] = [];
  const specs: LumynSpecResult[] = [];
  let newer = 0;
  for (const dir of Array.isArray(resultsDirs) ? resultsDirs : [resultsDirs]) {
    if (!existsSync(dir)) throw new Error(`Lumyn: results directory not found: ${dir}`);
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      const isRun = file.startsWith('run-');
      if (!isRun && !file.startsWith('spec-')) continue;
      const data = readJson<LumynRunInfo | LumynSpecResult>(join(dir, file));
      if (!data) continue;
      if (isNewerSchema(data)) newer += 1;
      else if (isRun) runs.push(data as LumynRunInfo);
      else specs.push(data as LumynSpecResult);
    }
  }
  if (newer > 0) {
    console.warn(
      `[lumyn] Skipped ${newer} results file(s) written by a newer version of Lumyn. ` +
        'Update the `lumyn` package that generates the report to the version of the adapters.',
    );
  }
  // Specs are merged across machines of the same framework only: a Jest and a Vitest file can share a path.
  const runOf = new Map(runs.map((run) => [run.runId, run]));
  const framework = (spec: LumynSpecResult) => runOf.get(spec.runId)?.environment.framework.name ?? '';
  // The same suite run in several browsers (Cypress on Chrome and on Firefox) is not one run split across machines:
  // each browser keeps its own results. Specs that already carry a project (Playwright) have it in their id.
  const browser = (spec: LumynSpecResult) =>
    spec.project ? '' : (runOf.get(spec.runId)?.environment.browser?.name ?? '');
  let merged = mergeSpecs(specs, (spec) => [spec.id, framework(spec), browser(spec)].join('\u0000'));

  // Several browsers of one framework: the browser becomes the project, so the results stay apart and can be filtered.
  const browsersOf = new Map<string, Set<string>>();
  for (const spec of merged) {
    if (browser(spec))
      browsersOf.set(framework(spec), (browsersOf.get(framework(spec)) ?? new Set()).add(browser(spec)));
  }
  merged = merged.map((spec) => {
    const name = browser(spec);
    if (!name || (browsersOf.get(framework(spec))?.size ?? 0) < 2) return spec;
    return {
      ...spec,
      id: stableId(spec.id, name),
      project: name,
      tests: spec.tests.map((test) => ({ ...test, id: stableId(test.id, name) })),
    };
  });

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
  // Files of one framework stay together, and the browsers of one file stay side by side.
  const frameworkOf = new Map(merged.map((spec) => [spec.id, framework(spec)]));
  merged.sort(
    (a, b) =>
      (frameworkOf.get(a.id) ?? '').localeCompare(frameworkOf.get(b.id) ?? '') ||
      a.relativePath.localeCompare(b.relativePath) ||
      (a.project ?? '').localeCompare(b.project ?? ''),
  );
  return { runs, specs: merged };
}

export interface BuildReportOptions {
  title?: string;
  generator?: { name: string; version: string };
  /** Rules of the traffic light (health score thresholds, blocking severities); `false` leaves it out. */
  gates?: LumynGateOptions | false;
  /**
   * Tests in quarantine: they run and are shown, but don't count in the health score or the traffic light. A path
   * to the quarantine file, the entries themselves, or `false` to turn it off. Default: `lumyn.quarantine.json` in
   * the current folder, when it exists. `buildReport` only takes entries: reading the file is up to `writeReport`.
   */
  quarantine?: string | LumynQuarantineEntry[] | false;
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

  const withTests = specs.map((spec) => {
    const tests = spec.tests.map((test) => ({
      ...test,
      attempts: test.attempts.map((attempt) =>
        attempt.error ? { ...attempt, category: attempt.category ?? categorizeFailure(attempt.error) } : attempt,
      ),
    }));
    return { ...spec, tests };
  });
  const quarantine = Array.isArray(options.quarantine) ? applyQuarantine(withTests, options.quarantine) : undefined;
  const reportSpecs = withTests.map((spec) => ({ ...spec, stats: computeStats(spec.tests, spec.durationMs) }));

  const report: LumynReport = {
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
    ...(quarantine ? { quarantine } : {}),
  };
  report.quality = evaluateQuality(report, options.gates);
  analyzeFailures(report);
  // Each spec keeps the run it came from: a merged report can mix Cypress, Playwright and unit test frameworks.
  const frameworkOf = new Map(runs.map((run) => [run.runId, run.environment.framework.name]));
  checkPractices(report, (spec) => frameworkOf.get(spec.runId) ?? report.environment.framework.name);
  return report;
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
  /** The replay player to copy next to a report that has recordings. Default: the one shipped in the package. */
  replayPlayerFile?: string;
  /**
   * History between runs: trends, flaky score, "since last run". Adapters turn it on by default with a local file
   * (`.lumyn/history.json` in the project); `false` turns it off. `root` is the project folder: relative paths and
   * git commands start there (default: the current folder).
   */
  history?: (LumynHistoryOptions & { path?: string; root?: string }) | false;
}

let warnedAboutCiHistory = false;

const warnAll = (warnings: string[]) => {
  for (const warning of warnings) console.warn(`[lumyn] History: ${warning}`);
};

/** Previous runs from the local history file, and how to save the current one. */
function localHistory(options: LumynHistoryOptions & { path: string }) {
  const previous = loadHistory(options.path);
  if (isNewerSchema(previous)) {
    // Rewriting it in the older format would lose what the newer version stored.
    console.warn(
      `[lumyn] The history in ${relative(process.cwd(), options.path) || options.path} was written by a newer ` +
        'version of Lumyn, so it was not read or updated. Update the `lumyn` package to use it.',
    );
    return undefined;
  }
  return {
    runs: previous?.runs ?? [],
    save: (current: LumynHistoryRun) => {
      const updated = updateHistory(previous, current, options.maxRuns);
      saveHistory(options.path, updated);
      if (!options.storage && detectCi() && !warnedAboutCiHistory) {
        warnedAboutCiHistory = true;
        console.warn(
          `[lumyn] History is kept in ${relative(process.cwd(), options.path) || options.path}, which is lost when ` +
            `this CI job ends. Keep that folder between runs (e.g. a CI cache) or choose a storage. See ${HISTORY_DOCS_URL}`,
        );
      }
    },
  };
}

/** Previous runs from the history branch, and how to save the current one (in CI only, unless `push` says so). */
function gitHistory(options: LumynHistoryOptions & { root?: string }, current: LumynHistoryRun) {
  const read = readGitHistory(
    { ...options, root: options.root ?? process.cwd() },
    current.branch,
    REPORT_HISTORY_RUNS - 1,
  );
  warnAll(read.warnings);
  const push = options.push ?? !!detectCi();
  return {
    runs: read.runs,
    save: (run: LumynHistoryRun) => {
      if (!push || !read.session?.folder) return;
      const saved = saveGitHistory(read.session, run, { baseBranch: options.baseBranch });
      warnAll(saved.warnings);
      if (saved.saved)
        console.log(`  ✦ Lumyn history: saved in the branch ${read.session.options.branch} (${saved.path})`);
    },
  };
}

/** Reads, compares and updates the history; returns the history section of the report. */
function applyHistory(
  report: LumynReport,
  runIds: string[],
  options: LumynHistoryOptions & { path?: string; root?: string },
  outDir: string,
) {
  const current = historyRunFromReport(report, runIds);
  const store =
    options.storage === 'git'
      ? gitHistory(options, current)
      : localHistory({
          ...options,
          path: options.path ?? resolve(options.root ?? process.cwd(), '.lumyn/history.json'),
        });
  if (!store) return undefined;
  // Whatever the storage keeps, the report embeds only the most recent runs.
  const past = store.runs.filter((run) => run.id !== current.id).slice(-(REPORT_HISTORY_RUNS - 1));
  const section = analyzeHistory(past, current);
  store.save(current);
  // A copy next to the report, so publishing the report folder also publishes the history it was built from.
  writeFileSync(
    join(outDir, 'history.json'),
    JSON.stringify({ schemaVersion: SCHEMA_VERSION, runs: [...past, current] } satisfies LumynHistory),
  );
  return section;
}

/** Builds the report and writes `index.html`, `report.json`, `failures.md` and the attachments to `outDir`. */
export function writeReport(options: WriteReportOptions): { report: LumynReport; indexFile: string } {
  const loaded = loadResults(options.resultsDir);
  const quarantine = Array.isArray(options.quarantine)
    ? options.quarantine
    : options.quarantine === false
      ? false
      : (loadQuarantine(options.quarantine) ?? false);
  const report = buildReport(loaded, { ...options, quarantine });
  for (const entry of report.quarantine?.unmatched ?? []) {
    console.warn(`[lumyn] Quarantine: no test "${entry.test}" in ${entry.file}. Was it renamed or removed?`);
  }
  mkdirSync(options.outDir, { recursive: true });
  if (options.history) {
    const runIds = loaded.runs.map((run) => run.runId);
    report.history = applyHistory(
      report,
      runIds.length > 0 ? runIds : [stableId(...loaded.specs.map((s) => s.runId))],
      options.history,
      options.outDir,
    );
    // Some rules of the pre-analysis use the history ("failing since commit X").
    if (report.history) analyzeFailures(report);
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

  // The replay player is a file of its own, so reports without a recording don't carry it.
  const playerFile = join(options.outDir, REPLAY_PLAYER_FILE);
  rmSync(playerFile, { force: true });
  const hasReplay = report.specs.some((spec) => spec.tests.some((test) => test.attempts.some((a) => a.replay)));
  if (hasReplay) {
    const player = options.replayPlayerFile ?? replayPlayerPath();
    if (existsSync(player)) copyFileSync(player, playerFile);
    else console.warn('[lumyn] The replay player is missing from the package: recordings will not play.');
  }

  const templateHtml = options.templateHtml ?? readFileSync(templatePath(), 'utf8');
  if (!templateHtml.includes(DATA_PLACEHOLDER)) {
    throw new Error('Lumyn: report template is missing the data placeholder');
  }
  const html = templateHtml.replace(DATA_PLACEHOLDER, () => serializeForHtml(report));
  const indexFile = join(options.outDir, 'index.html');
  writeFileSync(indexFile, html);
  // Compact: with thousands of tests an indented copy is twice the size of the report itself.
  writeFileSync(join(options.outDir, 'report.json'), JSON.stringify(report));
  // For the user's AI assistant. Always written, so an old file never describes failures that are already fixed.
  writeFileSync(join(options.outDir, 'failures.md'), failuresMarkdown(report));
  return { report, indexFile };
}

/**
 * Used by adapters at the end of a run: generates the report and prints where it is.
 * Never throws: a reporting problem must not fail the test run.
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
