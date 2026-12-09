import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import LumynReporter, { metaFromAnnotations } from '../src/index';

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
      annotations: [{ type: 'severity', description: 'blocker' }],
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
        ],
        annotations: [{ type: 'owner', description: 'Ana' }],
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

    expect(run.environment).toMatchObject({
      framework: { name: 'playwright', version: '1.65.2' },
      browser: { name: 'chromium' },
    });
  });
});
