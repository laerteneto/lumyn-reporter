import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  buildReport,
  commentMarker,
  formatDuration,
  githubPullRequest,
  postGitHubComment,
  summarizeRun,
  summaryMarkdown,
  writeJobSummary,
  type LumynReport,
} from '../src/index.js';
import { attempt, spec, test } from './fixtures.js';

const failedTest = (title: string, overrides: Parameters<typeof test>[1] = {}) =>
  test(title, {
    status: 'failed',
    attempts: [
      attempt({
        status: 'failed',
        category: 'assertion',
        error: { name: 'AssertionError', message: 'expected 1 to equal 2' },
      }),
    ],
    ...overrides,
  });

function report(): LumynReport {
  const tests = [
    test('opens the shop'),
    failedTest('calculates the total', { location: { file: 'cypress/e2e/cart.cy.js', line: 12 } }),
    failedTest('logs in', { severity: 'blocker' }),
    failedTest('pays with @team | #12 <b>'),
    test('loads prices', { flaky: true }),
    test('shows the logo'),
  ];
  const built = buildReport({ runs: [], specs: [spec('cypress/e2e/cart.cy.js', tests)] });
  const [, total, login, pays, , logo] = tests;
  built.history = {
    runs: [],
    removed: [],
    tests: {
      [total.id]: { results: [], flakyScore: 0, change: 'still-failing' },
      [pays.id]: { results: [], flakyScore: 0, change: 'new-failure' },
      [login.id]: { results: [], flakyScore: 0, change: 'new-failure' },
      [logo.id]: { results: [], flakyScore: 0, change: 'fixed' },
    },
  };
  return built;
}

describe('summarizeRun', () => {
  it('lists failed tests with new failures first, then by severity', () => {
    const summary = summarizeRun(report());
    expect(summary.status).toBe('red');
    expect(summary.failed.map((t) => t.title)).toEqual([
      'Suite › logs in',
      'Suite › pays with @team | #12 <b>',
      'Suite › calculates the total',
    ]);
    expect(summary.failed[2]).toMatchObject({ location: 'cypress/e2e/cart.cy.js:12', category: 'assertion' });
    expect(summary.changes).toEqual({ newFailures: 2, fixed: 1, stillFailing: 1 });
    expect(summary.fixed.map((t) => t.title)).toEqual(['Suite › shows the logo']);
    expect(summary.flaky.map((t) => t.title)).toEqual(['Suite › loads prices']);
    expect(summary.reasons[0]).toEqual({
      status: 'red',
      text: '1 test with a blocking severity (blocker, critical) failed',
    });
  });

  it('has no changes without a history', () => {
    const built = buildReport({ runs: [], specs: [spec('a.cy.js', [test('a')])] });
    const summary = summarizeRun(built);
    expect(summary.changes).toBeUndefined();
    expect(summary.status).toBe('green');
  });
});

describe('summaryMarkdown', () => {
  it('starts with the marker and answers "can we merge?" in the heading', () => {
    const markdown = summaryMarkdown(summarizeRun(report()), { key: 'E2E', reportUrl: 'https://ci/report' });
    const lines = markdown.split('\n');
    expect(lines[0]).toBe('<!-- lumyn-comment: E2E -->');
    expect(lines[1]).toMatch(/^### 🔴 Not ready for release · health score \d+$/);
    expect(markdown).toContain('**Lumyn Test Report** · 6 tests · 3 passed (1 flaky) · 3 failed · 1s');
    expect(markdown).toContain('Since the last run: **2 new failures**, 1 fixed, 1 still failing.');
    expect(markdown).toContain('| Test | Since the last run | Kind of failure | Likely cause |');
    expect(markdown).toContain('[Open the report](https://ci/report)');
    expect(markdown).toContain('<details><summary>1 test fixed since the last run</summary>');
  });

  it('keeps test titles from breaking the table, mentioning people or linking issues', () => {
    const markdown = summaryMarkdown(summarizeRun(report()));
    const row = markdown.split('\n').find((line) => line.includes('pays with'));
    expect(row).toContain('pays with @&#8203;team \\| #&#8203;12 &lt;b&gt;');
    // Five separators: the edges and three between four cells.
    expect(row!.replace(/\\\|/g, '').split('|')).toHaveLength(6);
  });

  it('lists ten failed tests and counts the rest', () => {
    const tests = Array.from({ length: 13 }, (_, i) => failedTest(`fails ${i}`));
    const markdown = summaryMarkdown(summarizeRun(buildReport({ runs: [], specs: [spec('a.cy.js', tests)] })));
    expect(markdown.match(/^\| Suite › fails/gm)).toHaveLength(10);
    expect(markdown).toContain('3 more failed tests in the report.');
    expect(markdown).not.toContain('Since the last run');
  });

  it('shows a green run in a line or two', () => {
    const markdown = summaryMarkdown(summarizeRun(buildReport({ runs: [], specs: [spec('a.cy.js', [test('a')])] })));
    expect(markdown).toContain('### 🟢 Ready for release · health score 100');
    expect(markdown).not.toContain('#### Failed tests');
  });
});

describe('commentMarker', () => {
  it('cannot close the HTML comment early', () => {
    expect(commentMarker('a --> b')).toBe('<!-- lumyn-comment: a - b -->');
  });
});

describe('formatDuration', () => {
  it('reads like a person would write it', () => {
    expect(formatDuration(850)).toBe('850 ms');
    expect(formatDuration(41_200)).toBe('41s');
    expect(formatDuration(133_000)).toBe('2m 13s');
    expect(formatDuration(3_840_000)).toBe('1h 4m');
  });
});

describe('GitHub', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumyn-comment-'));

  it('finds the pull request in the event that started the job', () => {
    const event = join(dir, 'event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { number: 7 } }));
    expect(githubPullRequest({ GITHUB_EVENT_PATH: event })).toBe(7);
    writeFileSync(event, JSON.stringify({ issue: { number: 8, pull_request: {} } }));
    expect(githubPullRequest({ GITHUB_EVENT_PATH: event })).toBe(8);
    writeFileSync(event, JSON.stringify({ ref: 'refs/heads/main' }));
    expect(githubPullRequest({ GITHUB_EVENT_PATH: event })).toBeUndefined();
    expect(githubPullRequest({})).toBeUndefined();
  });

  it('adds the summary to the job summary page', () => {
    const file = join(dir, 'summary.md');
    writeFileSync(file, 'before\n');
    expect(writeJobSummary('### Lumyn', { GITHUB_STEP_SUMMARY: file })).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('before\n### Lumyn\n');
    expect(writeJobSummary('### Lumyn', {})).toBe(false);
  });

  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const options = (fetch: typeof globalThis.fetch) => ({
    body: `${commentMarker('E2E')}\nnew`,
    key: 'E2E',
    pullRequest: 5,
    repository: 'acme/shop',
    token: 'test-token',
    fetch,
  });

  it('updates the comment an earlier run left', async () => {
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'GET') {
        return answer(200, [
          { id: 1, body: 'LGTM' },
          { id: 2, body: `${commentMarker('Unit')}\nother report` },
          { id: 3, body: `${commentMarker('E2E')}\nold` },
        ]);
      }
      return answer(200, {
        html_url: `https://github.com/acme/shop/pull/5#issuecomment-${String(url).split('/').pop()}`,
      });
    });
    const result = await postGitHubComment(options(fetch as typeof globalThis.fetch));
    expect(result).toEqual({ action: 'updated', url: 'https://github.com/acme/shop/pull/5#issuecomment-3' });
    const [url, init] = fetch.mock.calls[1];
    expect(url).toBe('https://api.github.com/repos/acme/shop/issues/comments/3');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({ body: `${commentMarker('E2E')}\nnew` });
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
  });

  it('creates one when there is none, looking through every page of comments', async () => {
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'GET') {
        const page = Number(new URL(String(url)).searchParams.get('page'));
        return answer(200, page === 1 ? Array.from({ length: 100 }, (_, i) => ({ id: i, body: 'hi' })) : []);
      }
      return answer(201, { html_url: 'https://github.com/acme/shop/pull/5#issuecomment-200' });
    });
    const result = await postGitHubComment(options(fetch as typeof globalThis.fetch));
    expect(result.action).toBe('created');
    expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'GET', 'POST']);
    expect(fetch.mock.calls[2][0]).toBe('https://api.github.com/repos/acme/shop/issues/5/comments');
  });

  it('explains a refusal', async () => {
    const fetch = vi.fn(async () => answer(403, { message: 'Resource not accessible by integration' }));
    await expect(postGitHubComment(options(fetch as typeof globalThis.fetch))).rejects.toThrow(
      /403.*Resource not accessible by integration.*pull-requests: write/,
    );
  });
});
