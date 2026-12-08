import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DATA_PLACEHOLDER,
  activeDuration,
  ResultsWriter,
  SCHEMA_VERSION,
  buildReport,
  loadResults,
  serializeForHtml,
  writeReport,
  type LumynReport,
} from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'lumyn-test-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  dirs.length = 0;
});

function run(runId: string, framework: string, browser?: string) {
  return {
    schemaVersion: SCHEMA_VERSION,
    runId,
    startedAt: 1_000,
    finishedAt: 5_000,
    environment: { framework: { name: framework }, browser: browser ? { name: browser } : undefined },
  };
}

describe('serializeForHtml', () => {
  it('cannot close the surrounding <script> tag', () => {
    const html = serializeForHtml({ message: '</script><script>alert(1)</script>', ls: ' ' });
    expect(html).not.toContain('</script>');
    expect(html).not.toContain('<');
    expect(JSON.parse(html)).toEqual({ message: '</script><script>alert(1)</script>', ls: ' ' });
  });
});

describe('ResultsWriter', () => {
  it('writes specs, runs and attachments with unique names', () => {
    const dir = tempDir();
    const writer = new ResultsWriter(dir);
    writer.prepare();
    const source = join(tempDir(), 'my shot (failed).png');
    writeFileSync(source, 'png');

    const a = writer.copyAttachment(source, 'spec.cy.js', { name: 'shot' })!;
    const b = writer.writeAttachment('hello', 'notes', 'text/plain', 'spec.cy.js');
    expect(a.path).toMatch(/^attachments\/[0-9a-f]{12}\/[0-9a-f]{6}-1-my-shot-failed\.png$/);
    expect(a).toMatchObject({ name: 'shot', contentType: 'image/png' });
    expect(b.path).toMatch(/notes\.txt$/);
    expect(readFileSync(join(dir, b.path), 'utf8')).toBe('hello');
    expect(writer.copyAttachment(join(dir, 'missing.png'), 'x')).toBeUndefined();

    writer.writeSpec(spec('spec.cy.js', [makeTest('a')]));
    writer.writeRun(run('r1', 'cypress'));
    const files = readdirSync(dir);
    expect(files).toContain('attachments');
    expect(files).toContain('run-r1.json');
    expect(files.some((f) => /^spec-[0-9a-f]{12}\.json$/.test(f))).toBe(true);
  });

  it('two writers never produce the same attachment name', () => {
    const source = join(tempDir(), 'a.png');
    writeFileSync(source, 'png');
    const one = new ResultsWriter(tempDir()).copyAttachment(source, 'same-scope')!;
    const two = new ResultsWriter(tempDir()).copyAttachment(source, 'same-scope')!;
    expect(one.path).not.toBe(two.path);
  });
});

describe('loadResults / buildReport', () => {
  it('merges several results folders and specs split across machines', () => {
    const machineA = tempDir();
    const machineB = tempDir();
    const a = new ResultsWriter(machineA);
    const b = new ResultsWriter(machineB);
    a.writeSpec(spec('login.cy.js', [makeTest('logs in')]));
    a.writeSpec(
      spec('cart.cy.js', [makeTest('adds'), makeTest('removes', { status: 'failed' })], {
        startedAt: 1_000,
        durationMs: 500,
      }),
    );
    b.writeSpec(spec('cart.cy.js', [makeTest('pays')], { startedAt: 2_000, durationMs: 1_000 }));
    a.writeRun(run('a', 'cypress', 'chrome'));
    b.writeRun(run('b', 'cypress', 'firefox'));

    const loaded = loadResults([machineA, machineB]);
    expect(loaded.runs).toHaveLength(2);
    expect(loaded.specs.map((s) => s.relativePath)).toEqual(['cart.cy.js', 'login.cy.js']);
    const cart = loaded.specs[0];
    expect(cart.tests.map((t) => t.title).sort()).toEqual(['adds', 'pays', 'removes']);
    expect(cart).toMatchObject({ startedAt: 1_000, durationMs: 2_000 });

    const report = buildReport(loaded);
    expect(report.stats).toMatchObject({ total: 4, passed: 3, failed: 1 });
    expect(report.environment.framework.name).toBe('cypress');
    expect(report.environment.browser).toBeUndefined(); // chrome + firefox
  });

  it('keeps the most recent result when the same test ran twice', () => {
    const dir = tempDir();
    const old = makeTest('t', { status: 'failed', attempts: [attempt({ startedAt: 1_000, status: 'failed' })] });
    const recent = makeTest('t', { status: 'passed', attempts: [attempt({ startedAt: 9_000 })] });
    new ResultsWriter(dir).writeSpec(spec('a.cy.js', [old]));
    const other = tempDir();
    new ResultsWriter(other).writeSpec(spec('a.cy.js', [recent]));
    const [merged] = loadResults([dir, other]).specs;
    expect(merged.tests).toHaveLength(1);
    expect(merged.tests[0].status).toBe('passed');
  });

  it('names mixed frameworks, categorizes failures and uses the run title', () => {
    const dir = tempDir();
    const writer = new ResultsWriter(dir);
    const failing = makeTest('fails', {
      status: 'failed',
      attempts: [attempt({ status: 'failed', error: { name: 'AssertionError', message: 'expected 1 to equal 2' } })],
    });
    writer.writeSpec(spec('a.cy.js', [failing]));
    writer.writeRun({ ...run('a', 'cypress'), title: 'Nightly' });
    writer.writeRun(run('b', 'playwright'));

    const report = buildReport(loadResults(dir));
    expect(report.title).toBe('Nightly');
    expect(report.environment.framework.name).toBe('cypress + playwright');
    expect(report.specs[0].tests[0].attempts[0].category).toBe('assertion');
    expect(buildReport(loadResults(dir), { title: 'Custom' }).title).toBe('Custom');
  });

  it('merges custom environment values from several runs', () => {
    const dir = tempDir();
    const writer = new ResultsWriter(dir);
    writer.writeSpec(spec('a.cy.js', [makeTest('t')]));
    writer.writeRun({
      ...run('a', 'cypress'),
      environment: { framework: { name: 'cypress' }, custom: { App: '1.2', Server: 'eu' } },
    });
    writer.writeRun({
      ...run('b', 'cypress'),
      environment: { framework: { name: 'cypress' }, custom: { App: '1.2', Server: 'us' } },
    });
    expect(buildReport(loadResults(dir)).environment.custom).toEqual({ App: '1.2', Server: 'eu / us' });
  });

  it('keeps same-named files of different frameworks apart and labels them', () => {
    const jest = tempDir();
    const vitest = tempDir();
    new ResultsWriter(jest).writeSpec(spec('tests/cart.test.ts', [makeTest('total')], { runId: 'j' }));
    new ResultsWriter(jest).writeRun({ ...run('j', 'jest'), runId: 'j' });
    new ResultsWriter(vitest).writeSpec(spec('tests/cart.test.ts', [makeTest('total')], { runId: 'v' }));
    new ResultsWriter(vitest).writeRun({ ...run('v', 'vitest'), runId: 'v' });

    const { specs } = loadResults([jest, vitest]);
    expect(specs.map((s) => s.project)).toEqual(['jest', 'vitest']);
    expect(new Set(specs.map((s) => s.id)).size).toBe(2);
    expect(new Set(specs.map((s) => s.tests[0].id)).size).toBe(2);
  });

  it('fails clearly when a results folder does not exist', () => {
    expect(() => loadResults('/definitely/not/here')).toThrow(/results directory not found/);
  });
});

describe('activeDuration', () => {
  it('counts overlapping runs once and ignores gaps between separate runs', () => {
    // parallel machines
    expect(
      activeDuration([
        [1_000, 1_010],
        [1_005, 1_015],
      ]),
    ).toBe(15);
    // two runs, hours apart
    expect(
      activeDuration([
        [1_000, 1_010],
        [9_000, 9_010],
      ]),
    ).toBe(20);
    // unknown start times (0) are ignored
    expect(activeDuration([[0, 50]])).toBe(0);
    expect(activeDuration([])).toBe(0);
  });
});

describe('writeReport', () => {
  it('injects the data once and copies attachments from every folder', () => {
    const machineA = tempDir();
    const machineB = tempDir();
    const out = tempDir();
    const shot = join(tempDir(), 'shot.png');
    writeFileSync(shot, 'png');
    for (const dir of [machineA, machineB]) {
      const writer = new ResultsWriter(dir);
      const stored = writer.copyAttachment(shot, 'a.cy.js')!;
      writer.writeSpec(
        spec(`${dir.slice(-6)}.cy.js`, [makeTest('t', { attempts: [attempt({ screenshots: [stored] })] })]),
      );
    }

    const template = `<html><script id="lumyn-data" type="application/json">${DATA_PLACEHOLDER}</script></html>`;
    const { report, indexFile } = writeReport({
      resultsDir: [machineA, machineB],
      outDir: out,
      templateHtml: template,
    });

    const html = readFileSync(indexFile, 'utf8');
    expect(html).not.toContain(DATA_PLACEHOLDER);
    const open = html.indexOf('>', html.indexOf('<script id="lumyn-data"')) + 1;
    const embedded = JSON.parse(html.slice(open, html.indexOf('</script>', open))) as LumynReport;
    expect(embedded.stats.total).toBe(2);
    expect(report.stats.total).toBe(2);
    for (const s of embedded.specs) {
      for (const shotFile of s.tests[0].attempts[0].screenshots)
        expect(existsSync(join(out, shotFile.path))).toBe(true);
    }
    expect(existsSync(join(out, 'report.json'))).toBe(true);
  });

  it('rejects a template without the data placeholder', () => {
    const dir = tempDir();
    new ResultsWriter(dir).writeSpec(spec('a.cy.js', [makeTest('t')]));
    expect(() => writeReport({ resultsDir: dir, outDir: tempDir(), templateHtml: '<html></html>' })).toThrow(
      /placeholder/,
    );
  });
});
