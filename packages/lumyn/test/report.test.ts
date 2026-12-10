import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('ResultsWriter.writeReplay', () => {
  // rrweb event types: 4 is the size and address of the page, 2 a snapshot of it, 3 a change.
  const events = [
    { type: 4, timestamp: 1_000, data: { href: 'http://localhost/', width: 800, height: 600 } },
    { type: 2, timestamp: 1_005, data: { node: { type: 0, childNodes: [], id: 1 } } },
    { type: 3, timestamp: 2_500, data: { source: 0, texts: [{ id: 7, value: '</script>"\\' }] } },
  ];

  it('writes a script that hands the gzipped events to the report, and says what it holds', () => {
    const dir = tempDir();
    const replay = new ResultsWriter(dir).writeReplay(events, 'cart.cy.js')!;
    expect(replay).toMatchObject({ startedAt: 1_000, durationMs: 1_500, events: 3 });
    expect(replay.truncated).toBeUndefined();
    expect(replay.path).toMatch(/^attachments\/[\w-]+\/[\w-]+-replay\.js$/);

    const script = readFileSync(join(dir, replay.path), 'utf8');
    const match = /^window\.__lumynReplay&&window\.__lumynReplay\("([^"]+)","([A-Za-z0-9+/=]+)"\);\n$/.exec(script)!;
    expect(match[1]).toBe(replay.id);
    expect(JSON.parse(gunzipSync(Buffer.from(match[2], 'base64')).toString('utf8'))).toEqual(events);
  });

  it('gives each recording its own id and marks a truncated one', () => {
    const writer = new ResultsWriter(tempDir());
    const first = writer.writeReplay(events, 'cart.cy.js')!;
    const second = writer.writeReplay(events, 'cart.cy.js', true)!;
    expect(second.id).not.toBe(first.id);
    expect(second.truncated).toBe(true);
  });

  it('writes nothing when there is no snapshot of the page to play from', () => {
    const dir = tempDir();
    expect(new ResultsWriter(dir).writeReplay([events[0], events[2]], 'cart.cy.js')).toBeUndefined();
    expect(new ResultsWriter(dir).writeReplay([], 'cart.cy.js')).toBeUndefined();
    expect(existsSync(join(dir, 'attachments'))).toBe(false);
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

  it('keeps the results of each browser when the same suite ran in several browsers', () => {
    const chrome = tempDir();
    const firefox = tempDir();
    const failing = makeTest('total', {
      status: 'failed',
      attempts: [attempt({ status: 'failed', startedAt: 1_000 })],
    });
    new ResultsWriter(chrome).writeSpec(spec('cart.cy.js', [failing], { runId: 'c' }));
    new ResultsWriter(chrome).writeRun(run('c', 'cypress', 'chrome'));
    new ResultsWriter(firefox).writeSpec(spec('cart.cy.js', [makeTest('total')], { runId: 'f' }));
    new ResultsWriter(firefox).writeRun(run('f', 'cypress', 'firefox'));

    const loaded = loadResults([chrome, firefox]);
    expect(loaded.specs.map((s) => s.project)).toEqual(['chrome', 'firefox']);
    expect(new Set(loaded.specs.map((s) => s.tests[0].id)).size).toBe(2);
    // The failure on Chrome is not hidden by the pass on Firefox.
    expect(buildReport(loaded).stats).toMatchObject({ total: 2, passed: 1, failed: 1 });
  });

  it('still merges machines that split one run in the same browser, and leaves a single browser unlabeled', () => {
    const a = tempDir();
    const b = tempDir();
    new ResultsWriter(a).writeSpec(spec('cart.cy.js', [makeTest('adds')], { runId: 'a' }));
    new ResultsWriter(a).writeRun(run('a', 'cypress', 'chrome'));
    new ResultsWriter(b).writeSpec(spec('cart.cy.js', [makeTest('pays')], { runId: 'b' }));
    new ResultsWriter(b).writeRun(run('b', 'cypress', 'chrome'));

    const { specs } = loadResults([a, b]);
    expect(specs).toHaveLength(1);
    expect(specs[0].project).toBeUndefined();
    expect(specs[0].tests.map((t) => t.title).sort()).toEqual(['adds', 'pays']);
    expect(specs[0].tests[0].id).toBe(makeTest('adds').id);
  });

  it('labels browsers and frameworks together in a report of everything', () => {
    const dirs = ['chrome', 'firefox', 'jest'].map((name) => {
      const dir = tempDir();
      const writer = new ResultsWriter(dir);
      writer.writeSpec(spec('cart.test.js', [makeTest('total')], { runId: name }));
      writer.writeRun(name === 'jest' ? run(name, 'jest') : run(name, 'cypress', name));
      return dir;
    });
    expect(loadResults(dirs).specs.map((s) => s.project)).toEqual(['cypress · chrome', 'cypress · firefox', 'jest']);
  });

  it('lists the files of each framework together, and the browsers of one file side by side', () => {
    const write = (name: string, framework: string, browser: string | undefined, files: string[]) => {
      const dir = tempDir();
      const writer = new ResultsWriter(dir);
      for (const file of files) writer.writeSpec(spec(file, [makeTest('total')], { runId: name }));
      writer.writeRun(run(name, framework, browser));
      return dir;
    };
    // Sorted by path alone, the Jest file would land between the two Cypress files.
    const dirs = [
      write('j', 'jest', undefined, ['tests/b.test.ts']),
      write('f', 'cypress', 'firefox', ['tests/a.cy.ts', 'tests/c.cy.ts']),
      write('c', 'cypress', 'chrome', ['tests/a.cy.ts', 'tests/c.cy.ts']),
    ];
    expect(loadResults(dirs).specs.map((s) => `${s.relativePath} (${s.project})`)).toEqual([
      'tests/a.cy.ts (cypress · chrome)',
      'tests/a.cy.ts (cypress · firefox)',
      'tests/c.cy.ts (cypress · chrome)',
      'tests/c.cy.ts (cypress · firefox)',
      'tests/b.test.ts (jest)',
    ]);
  });

  it('skips results written by a newer version of Lumyn, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dir = tempDir();
    const writer = new ResultsWriter(dir);
    writer.writeSpec(spec('a.cy.js', [makeTest('t')]));
    writer.writeSpec({
      ...spec('b.cy.js', [makeTest('t')]),
      schemaVersion: (SCHEMA_VERSION + 1) as typeof SCHEMA_VERSION,
    });
    expect(loadResults(dir).specs.map((s) => s.relativePath)).toEqual(['a.cy.js']);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/Skipped 1 results file\(s\) written by a newer version/);
    warn.mockRestore();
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

  it('copies the replay player only into a report that has a recording', () => {
    const template = `<html><script id="lumyn-data" type="application/json">${DATA_PLACEHOLDER}</script></html>`;
    const player = join(tempDir(), 'player.js');
    writeFileSync(player, '/* player */');
    const snapshot = [{ type: 2, timestamp: 1_000, data: {} }];

    const withReplay = tempDir();
    const writer = new ResultsWriter(withReplay);
    const replay = writer.writeReplay(snapshot, 'a.cy.js')!;
    writer.writeSpec(spec('a.cy.js', [makeTest('t', { attempts: [attempt({ status: 'failed', replay })] })]));
    const out = tempDir();
    writeReport({ resultsDir: withReplay, outDir: out, templateHtml: template, replayPlayerFile: player });
    expect(readFileSync(join(out, 'replay-player.js'), 'utf8')).toBe('/* player */');
    expect(existsSync(join(out, replay.path))).toBe(true);

    // The next run has no recording: the player left by the previous report goes away.
    const without = tempDir();
    new ResultsWriter(without).writeSpec(spec('a.cy.js', [makeTest('t')]));
    writeReport({ resultsDir: without, outDir: out, templateHtml: template, replayPlayerFile: player });
    expect(existsSync(join(out, 'replay-player.js'))).toBe(false);
  });

  it('rejects a template without the data placeholder', () => {
    const dir = tempDir();
    new ResultsWriter(dir).writeSpec(spec('a.cy.js', [makeTest('t')]));
    expect(() => writeReport({ resultsDir: dir, outDir: tempDir(), templateHtml: '<html></html>' })).toThrow(
      /placeholder/,
    );
  });
});
