import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import LumynReporter, { metaFromAnnotations, REPLAY_ENV } from '../src/index';
import { Recording } from '../src/recording';

/** What the fixture attaches for an attempt it recorded: a page, a snapshot of it and one change. */
function recordedPage(): Buffer {
  const recording = new Recording();
  recording.add(JSON.stringify({ type: 4, data: { href: 'http://localhost/', width: 800, height: 600 } }), 1_020);
  recording.add(JSON.stringify({ type: 2, data: { node: { type: 0, childNodes: [], id: 1 } } }), 1_030);
  recording.add(JSON.stringify({ type: 3, data: { source: 0, texts: [{ id: 7, value: '5.50' }] } }), 1_400);
  return recording.pack()!;
}

/** Minimal fakes of the Playwright reporter objects (only what the reporter reads). */
function fakeSuite(type: string, title: string, parent?: any, project?: string): any {
  return { type, title, parent, project: () => (project ? { name: project } : parent?.project()) };
}

function fakeTest(root: string, title: string, describe: any, outcome: string, line: number, extra: any = {}) {
  return {
    id: `${title}-${describe.project()?.name}`,
    title,
    parent: describe,
    location: { file: join(root, 'tests/cart.spec.ts'), line, column: 3 },
    tags: ['@smoke'],
    annotations: [],
    outcome: () => outcome,
    ...extra,
  };
}

function step(category: string, title: string, steps: any[] = [], extra: any = {}) {
  return { category, title, steps, startTime: new Date(1_000), duration: 10, ...extra };
}

describe('@lumyn/playwright', () => {
  it('maps annotations to metadata', () => {
    expect(
      metaFromAnnotations([
        { type: 'severity', description: 'Critical' },
        { type: 'owner', description: 'Ana' },
        { type: 'issue', description: 'https://jira/SHOP-1' },
        { type: 'skip' },
        { type: 'severity', description: 'whatever' },
        { type: 'epic', description: 'Shop' },
        { type: 'feature', description: 'Cart' },
        { type: 'story', description: 'Totals' },
        { type: 'parameter', description: 'user=admin' },
        { type: 'parameter', description: 'plan: pro' },
      ]),
    ).toEqual({
      severity: 'critical',
      owner: 'Ana',
      links: [{ type: 'issue', url: 'https://jira/SHOP-1' }],
      epic: 'Shop',
      feature: 'Cart',
      story: 'Totals',
      parameters: [
        { name: 'user', value: 'admin' },
        { name: 'plan', value: 'pro' },
      ],
    });
  });

  it('writes steps, errors, attachments, console and flaky status per project', () => {
    const root = mkdtempSync(join(tmpdir(), 'lumyn-pw-'));
    const reporter = new LumynReporter({ generateReport: false });
    const project = fakeSuite('project', 'chromium', undefined, 'chromium');
    const file = fakeSuite('file', 'tests/cart.spec.ts', project);
    const describe = fakeSuite('describe', 'Cart', file);
    const flaky = fakeTest(root, 'total', describe, 'flaky', 20, {
      annotations: [
        { type: 'severity', description: 'blocker' },
        { type: 'parameter', description: 'user=admin' },
      ],
    });
    const passing = fakeTest(root, 'adds', describe, 'expected', 10);
    const allTests = [flaky, passing];

    reporter.onBegin(
      {
        configFile: join(root, 'playwright.config.ts'),
        rootDir: root,
        version: '1.65.2',
        projects: [{ name: 'chromium', use: { defaultBrowserType: 'chromium' } }],
      } as any,
      { allTests: () => allTests } as any,
    );

    const video = join(root, 'video.webm');
    writeFileSync(video, 'webm');
    reporter.onTestEnd(
      flaky as any,
      {
        retry: 0,
        status: 'failed',
        startTime: new Date(1_000),
        duration: 500,
        error: {
          message:
            '\u001b[31mError: expect(locator).toHaveText(expected) failed\u001b[39m\n\nExpected: "25.40"\nReceived: "5.50"',
          snippet: '> 20 |   await expect(total).toHaveText("25.40");',
          location: { file: join(root, 'tests/cart.spec.ts'), line: 20, column: 5 },
        },
        steps: [
          step('hook', 'Before Hooks', [
            step('hook', 'beforeEach hook', [
              step('fixture', 'page', [step('pw:api', 'Create page')]),
              step('pw:api', 'Navigate', [], { subtitle: '/index.html' }),
            ]),
          ]),
          step('test.step', 'add items', [step('pw:api', 'Click', [], { subtitle: "getByRole('button')" })]),
          step('expect', 'Expect "toHaveText"', [], { subtitle: "locator('#total')", error: { message: 'mismatch' } }),
        ],
        attachments: [
          { name: 'screenshot', contentType: 'image/png', body: Buffer.from('png') },
          { name: 'video', contentType: 'video/webm', path: video },
          {
            name: 'lumyn-console',
            contentType: 'application/vnd.lumyn.console+json',
            body: Buffer.from(JSON.stringify([{ level: 'error', source: 'app', message: 'boom', timestamp: 1 }])),
          },
          {
            name: 'lumyn-network',
            contentType: 'application/vnd.lumyn.network+json',
            body: Buffer.from(
              JSON.stringify([{ method: 'GET', url: 'https://api.shop.test/cart', status: 503, startedAt: 1_010 }]),
            ),
          },
          { name: 'lumyn-replay', contentType: 'application/gzip', body: recordedPage() },
        ],
        // Playwright repeats the annotations declared with the test in each result.
        annotations: [
          { type: 'parameter', description: 'user=admin' },
          { type: 'owner', description: 'Ana' },
        ],
      } as any,
    );
    reporter.onTestEnd(
      flaky as any,
      { retry: 1, status: 'passed', startTime: new Date(2_000), duration: 300, steps: [], attachments: [] } as any,
    );
    reporter.onTestEnd(
      passing as any,
      { retry: 0, status: 'passed', startTime: new Date(500), duration: 100, steps: [], attachments: [] } as any,
    );
    reporter.onEnd({ status: 'passed', startTime: new Date(500), duration: 2_000 } as any);

    const resultsDir = join(root, 'lumyn-results');
    const files = readdirSync(resultsDir);
    const spec = JSON.parse(
      readFileSync(
        join(
          resultsDir,
          files.find((f) => f.startsWith('spec-'))!,
        ),
        'utf8',
      ),
    ) as LumynSpecResult;
    const run = JSON.parse(
      readFileSync(
        join(
          resultsDir,
          files.find((f) => f.startsWith('run-'))!,
        ),
        'utf8',
      ),
    ) as LumynRunInfo;

    expect(spec).toMatchObject({ relativePath: 'tests/cart.spec.ts', project: 'chromium' });
    expect(spec.tests.map((t) => t.title)).toEqual(['adds', 'total']); // file order, not completion order
    const total = spec.tests[1];
    expect(total).toMatchObject({ status: 'passed', flaky: true, tags: ['smoke'], severity: 'blocker', owner: 'Ana' });
    expect(total.titlePath).toEqual(['Cart', 'total']);
    expect(total.parameters).toEqual([{ name: 'user', value: 'admin' }]); // once, though it came twice

    const [first, second] = total.attempts;
    expect(first.status).toBe('failed');
    expect(first.error).toMatchObject({ name: 'Error', codeFrame: { file: 'tests/cart.spec.ts', line: 20 } });
    expect(first.error!.message).not.toContain('\u001b');
    expect(first.steps.map((s) => [s.name, s.message, s.hook ?? '-', s.state])).toEqual([
      ['navigate', '/index.html', 'before each', 'passed'],
      ['step', 'add items', '-', 'passed'],
      ['click', "getByRole('button')", '-', 'passed'],
      ['expect', 'locator(\'#total\')  "toHaveText"', '-', 'failed'],
    ]);
    expect(first.steps.map((s) => s.depth ?? 0)).toEqual([0, 0, 1, 0]);
    expect(first.screenshots).toHaveLength(1);
    expect(first.attachments!.map((a) => a.contentType)).toEqual(['video/webm']);
    expect(first.console).toEqual([{ level: 'error', source: 'app', message: 'boom', timestamp: 1 }]);
    expect(second.console).toBeUndefined(); // no fixture data → section hidden in the report
    // The fixture's requests become data of the attempt, not a file to download.
    expect(first.requests).toEqual([
      { method: 'GET', url: 'https://api.shop.test/cart', status: 503, startedAt: 1_010 },
    ]);
    expect(second.requests).toBeUndefined();
    // The recording of the page becomes the replay of the attempt: a script file the report loads.
    expect(first.replay).toMatchObject({ startedAt: 1_020, durationMs: 380, events: 3 });
    expect(readFileSync(join(resultsDir, first.replay!.path), 'utf8')).toMatch(/^window\.__lumynReplay&&/);
    expect(first.attachments!.map((a) => a.name)).toEqual(['video']);
    expect(second.replay).toBeUndefined();

    expect(run.environment).toMatchObject({
      framework: { name: 'playwright', version: '1.65.2' },
      browser: { name: 'chromium' },
    });
  });

  describe('replay option', () => {
    const saved = process.env[REPLAY_ENV];
    afterEach(() => {
      if (saved === undefined) delete process.env[REPLAY_ENV];
      else process.env[REPLAY_ENV] = saved;
    });

    it('tells the fixture what to record, and leaves a choice made in the environment alone', () => {
      process.env[REPLAY_ENV] = 'always';
      new LumynReporter({});
      expect(process.env[REPLAY_ENV]).toBe('always');
      new LumynReporter({ replay: false });
      expect(process.env[REPLAY_ENV]).toBe('off');
      new LumynReporter({ replay: 'on-failure' });
      expect(process.env[REPLAY_ENV]).toBe('on-failure');
    });

    it('`false` leaves out a recording that still arrives, and a broken one never fails the run', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      for (const [options, body] of [
        [{ replay: false }, recordedPage()],
        [{}, Buffer.from('not gzip')],
      ] as const) {
        const root = mkdtempSync(join(tmpdir(), 'lumyn-pw-'));
        const reporter = new LumynReporter({ generateReport: false, ...options });
        const file = fakeSuite('file', 'tests/cart.spec.ts', fakeSuite('project', '', undefined, ''));
        const failing = fakeTest(root, 'total', file, 'unexpected', 5);
        reporter.onBegin(
          { rootDir: root, version: '1.65.2', projects: [] } as any,
          { allTests: () => [failing] } as any,
        );
        reporter.onTestEnd(
          failing as any,
          {
            retry: 0,
            status: 'failed',
            startTime: new Date(1_000),
            duration: 500,
            steps: [],
            attachments: [{ name: 'lumyn-replay', contentType: 'application/gzip', body }],
          } as any,
        );
        reporter.onEnd({ status: 'failed', startTime: new Date(1_000), duration: 500 } as any);

        const resultsDir = join(root, 'lumyn-results');
        const spec = JSON.parse(
          readFileSync(
            join(
              resultsDir,
              readdirSync(resultsDir).find((f) => f.startsWith('spec-'))!,
            ),
            'utf8',
          ),
        ) as LumynSpecResult;
        expect(spec.tests[0].attempts[0].replay).toBeUndefined();
        expect(spec.tests[0].attempts[0].attachments).toBeUndefined();
        expect(existsSync(join(resultsDir, 'attachments'))).toBe(false);
      }
      // Only the broken recording is worth a warning.
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockRestore();
    });
  });
});
