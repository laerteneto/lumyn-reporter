#!/usr/bin/env node
/**
 * Generates a report for a synthetic suite, to see how Lumyn behaves with many tests: size of the HTML and of the
 * history file, and how long generating takes. Run `pnpm build` first.
 *
 *   node scripts/bench-report.mjs            # 5,000 tests, 20 past runs
 *   node scripts/bench-report.mjs 20000 50   # 20,000 tests, 50 past runs
 *
 * The report is written to a temporary folder (printed at the end), so it can be opened to check how it feels.
 */
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ResultsWriter, writeReport } from '../packages/lumyn/dist/index.js';

const totalTests = Number(process.argv[2] ?? 5_000);
const pastRuns = Number(process.argv[3] ?? 20);
const TESTS_PER_SPEC = 20;
const STEPS_PER_TEST = 12;
const start = 1_800_000_000_000;

const root = mkdtempSync(join(tmpdir(), 'lumyn-bench-'));
const resultsDir = join(root, 'results');
const outDir = join(root, 'report');
const historyPath = join(root, 'history.json');
const mb = (file) => `${(statSync(file).size / 1e6).toFixed(1)} MB`;

const writer = new ResultsWriter(resultsDir);
writer.prepare();
writer.writeRun({
  schemaVersion: 1,
  runId: 'bench',
  startedAt: start,
  finishedAt: start + 600_000,
  environment: { framework: { name: 'playwright', version: '1.65.2' }, browser: { name: 'chromium' } },
});

const testIds = [];
const specIds = [];
for (let s = 0; s * TESTS_PER_SPEC < totalTests; s++) {
  const tests = [];
  for (let i = 0; i < TESTS_PER_SPEC && testIds.length < totalTests; i++) {
    const n = testIds.length;
    const failed = n % 25 === 0;
    const id = `bench-test-${n}`;
    testIds.push(id);
    const title = `adds product ${i} to the cart and checks the total`;
    tests.push({
      id,
      title,
      titlePath: ['Cart', title],
      fullTitle: `Cart › ${title}`,
      status: failed ? 'failed' : 'passed',
      flaky: false,
      durationMs: 1_500,
      tags: n % 7 === 0 ? ['smoke'] : [],
      attempts: [
        {
          index: 0,
          status: failed ? 'failed' : 'passed',
          startedAt: start + n,
          durationMs: 1_500,
          screenshots: [],
          steps: Array.from({ length: STEPS_PER_TEST }, (_, k) => ({
            id: String(k),
            name: 'click',
            message: `getByRole('button', { name: 'Add product ${k} to cart' })`,
            state: 'passed',
            kind: 'parent',
            startedAt: start + n + k,
            durationMs: 40,
          })),
          ...(failed
            ? {
                error: {
                  name: 'Error',
                  message: `expect(locator).toHaveText(expected) failed\nExpected: "25.40"\nReceived: "27.${n % 90}"`,
                  stack: '    at tests/cart.spec.ts:10:5\n'.repeat(8),
                  codeFrame: {
                    frame: '> 10 |   await expect(total).toHaveText("25.40");',
                    file: 'tests/cart.spec.ts',
                    line: 10,
                    column: 3,
                  },
                },
              }
            : {}),
        },
      ],
    });
  }
  const id = `bench-spec-${s}`;
  specIds.push(id);
  writer.writeSpec({
    schemaVersion: 1,
    id,
    runId: 'bench',
    relativePath: `tests/area-${s % 20}/feature-${s}.spec.ts`,
    name: `feature-${s}.spec.ts`,
    startedAt: start,
    durationMs: 30_000,
    tests,
  });
}

const runs = Array.from({ length: pastRuns }, (_, r) => ({
  id: `past-${r}`,
  startedAt: start - (pastRuns - r) * 3_600_000,
  durationMs: 600_000,
  stats: { total: totalTests, passed: totalTests, failed: 0, flaky: 0, skipped: 0, pending: 0, passRate: 100 },
  branch: 'main',
  specs: specIds,
  tests: Object.fromEntries(
    testIds.map((id, n) => [
      id,
      { s: (n + r) % 40 === 0 ? 'failed' : 'passed', d: 1_500, p: Math.floor(n / TESTS_PER_SPEC) },
    ]),
  ),
}));
mkdirSync(root, { recursive: true });
writeFileSync(historyPath, JSON.stringify({ schemaVersion: 1, runs }));

const began = Date.now();
writeReport({
  resultsDir,
  outDir,
  title: `Benchmark: ${totalTests} tests`,
  history: pastRuns > 0 ? { storage: 'local', path: historyPath, maxRuns: pastRuns } : false,
});
console.log(`${totalTests} tests, ${pastRuns} past runs`);
console.log(`  generated in  ${Date.now() - began} ms`);
console.log(`  index.html    ${mb(join(outDir, 'index.html'))}`);
console.log(`  report.json   ${mb(join(outDir, 'report.json'))}`);
if (pastRuns > 0) console.log(`  history file  ${mb(historyPath)}`);
console.log(`  report        ${join(outDir, 'index.html')}`);
