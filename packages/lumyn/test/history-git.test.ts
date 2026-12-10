import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ResultsWriter,
  SCHEMA_VERSION,
  branchFolder,
  readGitHistory,
  runFileName,
  saveGitHistory,
  writeReport,
  type LumynHistoryOptions,
} from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** A bare repository standing in for GitHub, and a clone of it where the tests run. */
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-git-'));
  const remote = join(root, 'remote.git');
  git(root, 'init', '--quiet', '--bare', '-b', 'main', remote);
  return { root, remote, clone: (name = 'project') => clone(root, remote, name) };
}

function clone(root: string, remote: string, name: string) {
  const dir = join(root, name);
  mkdirSync(dir);
  git(dir, 'init', '--quiet', '-b', 'main');
  git(dir, 'remote', 'add', 'origin', remote);
  return dir;
}

const remoteFiles = (remote: string) =>
  git(remote, 'ls-tree', '-r', '--name-only', 'lumyn-history').split('\n').filter(Boolean);

let counter = 0;

/** One test run of `cart.cy.js` on a code branch, reported with the given history options. */
function runTests(
  project: string,
  options: { branch?: string; status?: 'passed' | 'failed'; startedAt?: number; history: LumynHistoryOptions },
) {
  counter += 1;
  const results = join(project, `results-${counter}`);
  const runId = `run-${counter}`;
  const status = options.status ?? 'passed';
  const startedAt = options.startedAt ?? 1_800_000_000_000 + counter * 60_000;
  const writer = new ResultsWriter(results);
  writer.prepare();
  const t = makeTest('total', {
    status,
    attempts: [attempt({ status, ...(status === 'failed' ? { error: { name: 'Error', message: 'boom' } } : {}) })],
  });
  writer.writeSpec(spec('cart.cy.js', [t], { runId, startedAt }));
  writer.writeRun({
    schemaVersion: SCHEMA_VERSION,
    runId,
    startedAt,
    finishedAt: startedAt + 1_000,
    environment: { framework: { name: 'cypress' }, ci: options.branch ? { branch: options.branch } : undefined },
  });
  const { report } = writeReport({
    resultsDir: results,
    outDir: join(project, 'report'),
    templateHtml: '__LUMYN_DATA__',
    history: { storage: 'git', root: project, ...options.history },
  });
  return { report, testId: t.id };
}

const env = { ...process.env };
beforeEach(() => {
  // The base branch must not come from the CI this suite happens to run in.
  delete process.env.GITHUB_BASE_REF;
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  process.env = { ...env };
  vi.restoreAllMocks();
});

describe('git history storage', () => {
  it('saves each CI run as a small file in the history branch and compares with the previous ones', () => {
    const { remote, clone } = setup();
    const project = clone();

    const first = runTests(project, { branch: 'main', history: { push: true } });
    expect(first.report.history).toBeUndefined();
    expect(remoteFiles(remote)).toEqual([expect.stringMatching(/^main\/2027-\d\d-\d\dT[\d-]+Z-[0-9a-f]{12}\.json$/)]);

    const second = runTests(project, { branch: 'main', status: 'failed', history: { push: true } });
    expect(second.report.history?.tests[second.testId]).toMatchObject({ change: 'new-failure' });
    expect(remoteFiles(remote)).toHaveLength(2);

    // Plumbing only: the project's working tree, index and local branches are left alone.
    expect(git(project, 'status', '--porcelain', '--untracked-files=no')).toBe('');
    expect(git(project, 'for-each-ref', '--format=%(refname)')).toBe('refs/remotes/origin/lumyn-history');
  });

  it('only reads on a machine that does not push (a developer running the tests)', () => {
    const { remote, clone } = setup();
    runTests(clone('ci'), { branch: 'main', history: { push: true } });

    const local = runTests(clone('laptop'), { branch: 'main', status: 'failed', history: { push: false } });
    expect(local.report.history?.tests[local.testId]).toMatchObject({ change: 'new-failure' });
    expect(remoteFiles(remote)).toHaveLength(1);
  });

  it('starts a new code branch from the history of the main branch', () => {
    const { remote, clone } = setup();
    const project = clone();
    runTests(project, { branch: 'main', history: { push: true } });

    const feature = runTests(project, { branch: 'feature/login', status: 'failed', history: { push: true } });
    expect(feature.report.history?.tests[feature.testId]).toMatchObject({ change: 'new-failure' });
    expect(
      remoteFiles(remote)
        .map((path) => path.split('/')[0])
        .sort(),
    ).toEqual([branchFolder('feature/login'), 'main']);
  });

  it('keeps the last runs of each branch and removes branches with no recent run', () => {
    const { remote, clone } = setup();
    const project = clone();
    // A branch whose last run was in 2020: well past the 90 days.
    runTests(project, { branch: 'old-experiment', startedAt: Date.UTC(2020, 0, 1), history: { push: true } });
    for (let i = 0; i < 3; i++) runTests(project, { branch: 'main', history: { push: true, maxRuns: 2 } });

    const files = remoteFiles(remote);
    expect(files.filter((path) => path.startsWith('main/'))).toHaveLength(2);
    expect(files.some((path) => path.startsWith('old-experiment/'))).toBe(false);
  });

  it('does not lose a run when another job pushed in the meantime', () => {
    const { remote, clone } = setup();
    const project = clone('job-a');
    runTests(project, { branch: 'main', history: { push: true } });

    // Job A reads the history, then job B pushes its run before job A saves.
    const read = readGitHistory({ root: project }, 'main', 29);
    runTests(clone('job-b'), { branch: 'main', history: { push: true } });
    const run = { id: 'job-a', startedAt: Date.UTC(2027, 5, 1), durationMs: 1, stats: read.runs[0].stats, tests: {} };
    const saved = saveGitHistory(read.session!, run);

    expect(saved).toMatchObject({ saved: true, warnings: [] });
    expect(remoteFiles(remote)).toHaveLength(3);
    expect(remoteFiles(remote)).toContain(`main/${runFileName(run)}`);
  });

  it('never breaks the test run: no repository, or a remote it cannot reach', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { root, clone } = setup();

    const notARepo = join(root, 'plain-folder');
    mkdirSync(notARepo);
    expect(runTests(notARepo, { branch: 'main', history: { push: true } }).report.history).toBeUndefined();

    const project = clone();
    git(project, 'remote', 'set-url', 'origin', join(root, 'does-not-exist.git'));
    expect(runTests(project, { branch: 'main', history: { push: true } }).report.history).toBeUndefined();

    const messages = warn.mock.calls.flat().join('\n');
    expect(messages).toMatch(/not inside a git repository/);
    expect(messages).toMatch(/could not reach the remote "origin"/);
  });

  it('refuses a remote or a branch that git would read as one of its options', () => {
    const { clone } = setup();
    const project = clone();
    for (const options of [{ remote: '--upload-pack=touch pwned' }, { branch: '-x' }, { remote: '' }]) {
      const read = readGitHistory({ root: project, ...options }, 'main', 10);
      expect(read.runs).toEqual([]);
      expect(read.session).toBeUndefined();
      expect(read.warnings.join('\n')).toMatch(/is not a valid name/);
    }
  });

  it('names folders and files so they are safe, sorted by time and different for different branches', () => {
    expect(branchFolder('main')).toBe('main');
    expect(branchFolder('feature/login')).toMatch(/^feature_login-[0-9a-f]{6}$/);
    expect(branchFolder('feature/login')).not.toBe(branchFolder('feature_login'));
    expect(branchFolder('../etc')).not.toContain('/');
    expect(runFileName({ id: 'x', startedAt: Date.UTC(2026, 11, 8, 10, 40, 35, 123) })).toMatch(
      /^2026-12-08T10-40-35Z-[0-9a-f]{12}\.json$/,
    );
  });
});
