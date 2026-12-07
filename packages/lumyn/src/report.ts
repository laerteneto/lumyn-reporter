import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  SCHEMA_VERSION,
  type LumynEnvironment,
  type LumynReport,
  type LumynRunInfo,
  type LumynSpecResult,
} from '@lumyn/schema';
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

/** Reads every run/spec file in a results directory (works with results merged from parallel machines). */
export function loadResults(resultsDir: string): LoadedResults {
  if (!existsSync(resultsDir)) throw new Error(`Lumyn: results directory not found: ${resultsDir}`);
  const runs: LumynRunInfo[] = [];
  const specs: LumynSpecResult[] = [];
  for (const file of readdirSync(resultsDir)) {
    if (!file.endsWith('.json')) continue;
    if (file.startsWith('run-')) {
      const run = readJson<LumynRunInfo>(join(resultsDir, file));
      if (run) runs.push(run);
    } else if (file.startsWith('spec-')) {
      const spec = readJson<LumynSpecResult>(join(resultsDir, file));
      if (spec) specs.push(spec);
    }
  }
  specs.sort(
    (a, b) => a.relativePath.localeCompare(b.relativePath) || (a.project ?? '').localeCompare(b.project ?? ''),
  );
  return { runs, specs };
}

export interface BuildReportOptions {
  title?: string;
  generator?: { name: string; version: string };
}

export function buildReport({ runs, specs }: LoadedResults, options: BuildReportOptions = {}): LumynReport {
  const startedAt = Math.min(...runs.map((r) => r.startedAt), ...specs.map((s) => s.startedAt));
  const finishedAt = Math.max(
    ...runs.map((r) => r.finishedAt),
    ...specs.map((s) => s.startedAt + s.durationMs),
  );
  const safeStart = Number.isFinite(startedAt) ? startedAt : Date.now();
  const safeEnd = Number.isFinite(finishedAt) ? finishedAt : safeStart;

  const environment: LumynEnvironment = runs[0]?.environment ?? { framework: { name: 'unknown' } };
  const reportSpecs = specs.map((spec) => ({ ...spec, stats: computeStats(spec.tests, spec.durationMs) }));

  return {
    schemaVersion: SCHEMA_VERSION,
    generator: options.generator ?? { name: 'lumyn', version: lumynVersion() },
    title: options.title ?? runs.find((r) => r.title)?.title ?? 'Lumyn Test Report',
    generatedAt: Date.now(),
    startedAt: safeStart,
    finishedAt: safeEnd,
    environment,
    stats: computeStats(
      specs.flatMap((s) => s.tests),
      safeEnd - safeStart,
    ),
    specs: reportSpecs,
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
  resultsDir: string;
  outDir: string;
  /** Contents of the report UI (single HTML file containing {@link DATA_PLACEHOLDER}). Default: the built-in UI. */
  templateHtml?: string;
}

/** Builds the report and writes `index.html`, `report.json` and the attachments to `outDir`. */
export function writeReport(options: WriteReportOptions): { report: LumynReport; indexFile: string } {
  const report = buildReport(loadResults(options.resultsDir), options);
  mkdirSync(options.outDir, { recursive: true });

  // Only remove what Lumyn owns: outDir may be a folder with other content.
  rmSync(join(options.outDir, 'attachments'), { recursive: true, force: true });
  const attachments = join(options.resultsDir, 'attachments');
  if (existsSync(attachments)) {
    cpSync(attachments, join(options.outDir, 'attachments'), { recursive: true });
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
