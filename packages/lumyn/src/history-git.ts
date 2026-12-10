import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SCHEMA_VERSION, type LumynHistory, type LumynHistoryRun } from '@lumyn/schema';
import { stableId } from './ids.js';

/**
 * History kept in a branch of the project's own repository (`storage: 'git'`).
 *
 * Layout of the history branch: one folder per code branch, one small file per run, each file a {@link LumynHistory}
 * with a single run:
 *
 *     main/2026-12-08T10-40-35Z-1a2b3c4d5e6f.json
 *     feature_login-3f2a1b/2026-12-08T11-02-10Z-9e8d7c6b5a4f.json
 *
 * Everything is done with git plumbing in the project's repository: nothing is checked out, and the working tree, the
 * index and the local branches are never touched. Like any push, saving a run updates the remote-tracking ref
 * (`origin/lumyn-history`).
 */

export const DEFAULT_GIT_HISTORY_BRANCH = 'lumyn-history';
export const DEFAULT_GIT_HISTORY_RUNS = 100;
export const DEFAULT_GIT_REMOVE_AFTER_DAYS = 90;

export interface GitHistoryOptions {
  /** Folder inside the repository the git commands run from (the project root). */
  root: string;
  /** Branch that holds the history. Default: `lumyn-history`. */
  branch?: string;
  /** Remote to read from and push to. Default: `origin`. */
  remote?: string;
  /** Code branch a new branch starts from. Default: the repository's default branch, else `main` or `master`. */
  baseBranch?: string;
  /** Runs kept per code branch. Default: 100. */
  maxRuns?: number;
  /** The history of a code branch with no run for this many days is removed. Default: 90. */
  removeAfterDays?: number;
}

export interface GitHistoryRead {
  /** Previous runs to compare with, oldest first. */
  runs: LumynHistoryRun[];
  /** Folder (code branch) the runs were read from; differs from the current branch on its first run. */
  readFrom?: string;
  /** Problems found on the way, for the caller to print. The run itself is never affected. */
  warnings: string[];
  /** Present when the history could be read; needed to save the current run. */
  session?: GitHistorySession;
}

export interface GitHistorySession {
  options: Required<Omit<GitHistoryOptions, 'baseBranch'>>;
  /** Folder of the current code branch. */
  folder?: string;
  /** Commit of the history branch that was read, or nothing when the branch does not exist yet. */
  tip?: string;
  shallow: boolean;
}

const GIT_TIMEOUT_MS = 60_000;
const PUSH_ATTEMPTS = 4;
const RUN_FILE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})Z-[\w-]+\.json$/;

/** Identity of the commits on the history branch: they are made by Lumyn, not by whoever ran the tests. */
const COMMIT_IDENTITY = {
  GIT_AUTHOR_NAME: 'Lumyn',
  GIT_AUTHOR_EMAIL: 'noreply@lumyn.invalid',
  GIT_COMMITTER_NAME: 'Lumyn',
  GIT_COMMITTER_EMAIL: 'noreply@lumyn.invalid',
};

interface GitResult {
  ok: boolean;
  stdout: Buffer;
  stderr: string;
  /** git itself could not be started (not installed). */
  missing?: boolean;
}

function git(cwd: string, args: string[], options: { input?: string | Buffer; env?: Record<string, string> } = {}) {
  const result = spawnSync('git', args, {
    cwd,
    input: options.input,
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: 512 * 1024 * 1024,
    // Never wait for a password: a CI job has no one to type it, and a local run must not hang.
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', ...options.env },
  });
  const missing = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
  return {
    ok: !result.error && result.status === 0,
    stdout: result.stdout ?? Buffer.alloc(0),
    stderr: result.error && !missing ? String(result.error.message) : (result.stderr?.toString('utf8') ?? ''),
    missing,
  } satisfies GitResult;
}

const text = (result: GitResult) => result.stdout.toString('utf8').trim();
/** The first line of git's message, without its `fatal:`/`error:` prefix. */
const reason = (result: GitResult) =>
  result.stderr
    .split('\n')
    .map((line) => line.replace(/^(fatal|error|remote):\s*/i, '').trim())
    .find(Boolean) ?? 'unknown error';

/** Folder name of a code branch: readable, safe on every OS, and different for branches that differ. */
export function branchFolder(branch: string): string {
  const safe = branch
    .replace(/[^\w.-]+/g, '_')
    .replace(/^[.]+/, '_')
    .slice(0, 80);
  return safe === branch ? safe : `${safe}-${stableId(branch).slice(0, 6)}`;
}

/** File name of a run: its start time first, so names sort in time order, then a short id. */
export function runFileName(run: Pick<LumynHistoryRun, 'id' | 'startedAt'>): string {
  const time = new Date(run.startedAt)
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/:/g, '-');
  return `${time}-${stableId(run.id)}.json`;
}

function runFileTime(name: string): number | undefined {
  const match = RUN_FILE.exec(name);
  if (!match) return undefined;
  const [, y, mo, d, h, mi, s] = match;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
}

/** Code branch names from CI variables come as `refs/heads/x` or `origin/x`. */
function cleanBranch(branch: string | undefined, remote: string): string | undefined {
  let name = branch?.trim().replace(/^refs\/heads\//, '');
  if (name?.startsWith(`${remote}/`)) name = name.slice(remote.length + 1);
  return name && name !== 'HEAD' ? name : undefined;
}

/** All files of the history branch at `tip`, grouped by folder (code branch), each list sorted oldest first. */
function listFolders(cwd: string, tip: string | undefined): Map<string, string[]> {
  const folders = new Map<string, string[]>();
  if (!tip) return folders;
  const result = git(cwd, ['ls-tree', '-r', '--name-only', '-z', tip]);
  if (!result.ok) throw new Error(`could not list the history branch: ${reason(result)}`);
  for (const path of result.stdout.toString('utf8').split('\0')) {
    const slash = path.indexOf('/');
    if (slash <= 0 || !RUN_FILE.test(path.slice(slash + 1))) continue;
    const folder = path.slice(0, slash);
    folders.set(folder, [...(folders.get(folder) ?? []), path.slice(slash + 1)]);
  }
  for (const files of folders.values()) files.sort();
  return folders;
}

/** Reads several files of a commit in one git process (`cat-file --batch`). */
function readFiles(cwd: string, tip: string, paths: string[]): Map<string, string> {
  const contents = new Map<string, string>();
  if (paths.length === 0) return contents;
  const result = git(cwd, ['cat-file', '--batch'], { input: paths.map((path) => `${tip}:${path}\n`).join('') });
  if (!result.ok) throw new Error(`could not read the history branch: ${reason(result)}`);
  const out = result.stdout;
  let offset = 0;
  for (const path of paths) {
    const end = out.indexOf(0x0a, offset);
    if (end === -1) break;
    const header = out.subarray(offset, end).toString('utf8').split(' ');
    offset = end + 1;
    if (header[1] !== 'blob') continue; // `<path> missing`
    const size = Number(header[2]);
    contents.set(path, out.subarray(offset, offset + size).toString('utf8'));
    offset += size + 1;
  }
  return contents;
}

/** Fetches the history branch; returns its commit, or nothing when the branch does not exist yet. */
function fetchTip(cwd: string, options: GitHistorySession['options'], shallow: boolean): string | undefined {
  const ref = `refs/heads/${options.branch}`;
  const exists = git(cwd, ['ls-remote', '--heads', options.remote, ref]);
  if (!exists.ok) throw new Error(`could not reach the remote "${options.remote}": ${reason(exists)}`);
  if (!text(exists)) return undefined;
  // A shallow CI clone stays shallow; a full clone is not turned into a shallow one.
  const fetched = git(cwd, [
    'fetch',
    '--no-tags',
    '--quiet',
    // Only FETCH_HEAD: no remote-tracking ref is created or moved in the project.
    '--refmap=',
    ...(shallow ? ['--depth=1'] : []),
    options.remote,
    ref,
  ]);
  if (!fetched.ok) throw new Error(`could not fetch the branch "${options.branch}": ${reason(fetched)}`);
  const tip = git(cwd, ['rev-parse', '--verify', '--quiet', 'FETCH_HEAD^{commit}']);
  if (!tip.ok) throw new Error(`could not read the branch "${options.branch}" after fetching it`);
  return text(tip);
}

function baseCandidates(cwd: string, remote: string, configured?: string): string[] {
  if (configured) return [configured];
  const fromRemote = git(cwd, ['symbolic-ref', '--short', '-q', `refs/remotes/${remote}/HEAD`]);
  return [
    process.env.GITHUB_BASE_REF, // GitHub, target of a pull request
    fromRemote.ok ? cleanBranch(text(fromRemote), remote) : undefined,
    'main',
    'master',
  ].filter((name): name is string => !!name);
}

/**
 * Reads the previous runs of the current code branch from the history branch. A branch with no run yet gets the
 * runs of the base branch, so its first report already has something to compare with. Never throws.
 */
export function readGitHistory(
  options: GitHistoryOptions,
  codeBranch: string | undefined,
  maxRuns: number,
): GitHistoryRead {
  const resolved: GitHistorySession['options'] = {
    root: options.root,
    branch: options.branch ?? DEFAULT_GIT_HISTORY_BRANCH,
    remote: options.remote ?? 'origin',
    maxRuns: options.maxRuns ?? DEFAULT_GIT_HISTORY_RUNS,
    removeAfterDays: options.removeAfterDays ?? DEFAULT_GIT_REMOVE_AFTER_DAYS,
  };
  const cwd = options.root;
  // git reads a value that starts with a dash as one of its own options, whatever it was meant to be.
  for (const [option, value] of [
    ['remote', resolved.remote],
    ['branch', resolved.branch],
  ]) {
    if (!value || value.startsWith('-')) {
      return {
        runs: [],
        warnings: [`the history ${option} "${value}" is not a valid name, so the history was not used.`],
      };
    }
  }
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  if (top.missing) return { runs: [], warnings: ['git is not installed, so the history in git was not used.'] };
  if (!top.ok) return { runs: [], warnings: [`${cwd} is not inside a git repository, so the history was not used.`] };

  let branch = cleanBranch(codeBranch, resolved.remote);
  if (!branch) {
    const head = git(cwd, ['symbolic-ref', '--short', '-q', 'HEAD']);
    branch = head.ok ? cleanBranch(text(head), resolved.remote) : undefined;
  }
  const shallow = text(git(cwd, ['rev-parse', '--is-shallow-repository'])) === 'true';

  try {
    const tip = fetchTip(cwd, resolved, shallow);
    const session: GitHistorySession = { options: resolved, folder: branch && branchFolder(branch), tip, shallow };
    const folders = listFolders(cwd, tip);
    let readFrom = session.folder && folders.has(session.folder) ? session.folder : undefined;
    if (!readFrom) {
      readFrom = baseCandidates(cwd, resolved.remote, options.baseBranch)
        .map(branchFolder)
        .find((folder) => folders.has(folder));
    }
    const warnings: string[] = [];
    if (!branch) warnings.push('the code branch is unknown (detached HEAD), so this run is compared but not saved.');
    if (!readFrom || !tip) return { runs: [], session, warnings };

    const files = (folders.get(readFrom) ?? []).slice(-maxRuns).map((name) => `${readFrom}/${name}`);
    const runs: LumynHistoryRun[] = [];
    let newer = 0;
    for (const [path, content] of readFiles(cwd, tip, files)) {
      try {
        const data = JSON.parse(content) as LumynHistory;
        if (typeof data.schemaVersion === 'number' && data.schemaVersion > SCHEMA_VERSION) newer += 1;
        else if (Array.isArray(data.runs)) runs.push(...data.runs);
      } catch {
        warnings.push(`skipped ${path}, which is not valid JSON.`);
      }
    }
    if (newer > 0) warnings.push(`skipped ${newer} run(s) saved by a newer version of Lumyn.`);
    runs.sort((a, b) => a.startedAt - b.startedAt);
    return { runs, readFrom, session, warnings };
  } catch (error) {
    return { runs: [], warnings: [`${error instanceof Error ? error.message : error}. The history was not used.`] };
  }
}

/** Waits without blocking the CPU, between two push attempts. */
function pause(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Files to delete: runs of this branch beyond the limit, and the whole history of branches with no recent run. */
function filesToRemove(
  folders: Map<string, string[]>,
  folder: string,
  newFile: string,
  options: GitHistorySession['options'],
  keep: Set<string>,
  now: number,
): string[] {
  const removed: string[] = [];
  const own = [...new Set([...(folders.get(folder) ?? []), newFile])].sort();
  for (const name of own.slice(0, Math.max(0, own.length - Math.max(1, options.maxRuns)))) {
    removed.push(`${folder}/${name}`);
  }
  const limit = now - options.removeAfterDays * 24 * 60 * 60 * 1000;
  for (const [other, files] of folders) {
    if (other === folder || keep.has(other)) continue;
    const newest = runFileTime(files[files.length - 1]);
    if (newest !== undefined && newest < limit) removed.push(...files.map((name) => `${other}/${name}`));
  }
  return removed;
}

/**
 * Builds a commit on top of `tip` (or a first commit) with the new run added and old runs removed, using a temporary
 * index so the project's own index and working tree are left alone.
 */
function commitRun(
  cwd: string,
  tip: string | undefined,
  path: string,
  content: string,
  removed: string[],
  message: string,
): string {
  const dir = mkdtempSync(join(tmpdir(), 'lumyn-git-'));
  const env = { ...COMMIT_IDENTITY, GIT_INDEX_FILE: join(dir, 'index') };
  const step = (args: string[], input?: string) => {
    const result = git(cwd, args, { env, input });
    if (!result.ok) throw new Error(`git ${args[0]} failed: ${reason(result)}`);
    return text(result);
  };
  try {
    step(tip ? ['read-tree', tip] : ['read-tree', '--empty']);
    const blob = step(['hash-object', '-w', '--stdin'], content);
    step(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`]);
    if (removed.length > 0) step(['update-index', '--force-remove', '-z', '--stdin'], removed.join('\0') + '\0');
    const tree = step(['write-tree']);
    return step(['commit-tree', tree, ...(tip ? ['-p', tip] : []), '-m', message]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface GitHistorySave {
  saved: boolean;
  /** Path of the run file in the history branch. */
  path?: string;
  /** Files removed by the cleanup. */
  removed: string[];
  warnings: string[];
}

/**
 * Saves the current run in the history branch and pushes it. When another job pushed in the meantime, it fetches the
 * new state and tries again: each run has its own file, so two jobs never edit the same one. Never throws.
 */
export function saveGitHistory(
  session: GitHistorySession,
  run: LumynHistoryRun,
  options: { baseBranch?: string; now?: number } = {},
): GitHistorySave {
  const { options: resolved, folder } = session;
  if (!folder) return { saved: false, removed: [], warnings: [] };
  const cwd = resolved.root;
  const name = runFileName(run);
  const path = `${folder}/${name}`;
  const content = JSON.stringify({ schemaVersion: SCHEMA_VERSION, runs: [run] } satisfies LumynHistory);
  // The base branch is what new branches start from: it is never removed for being old.
  const keep = new Set(baseCandidates(cwd, resolved.remote, options.baseBranch).map(branchFolder));
  const message = `lumyn: record a run of ${folder} [skip ci]`;

  let tip = session.tip;
  try {
    for (let attempt = 1; attempt <= PUSH_ATTEMPTS; attempt++) {
      const folders = listFolders(cwd, tip);
      const removed = filesToRemove(folders, folder, name, resolved, keep, options.now ?? Date.now());
      const commit = commitRun(cwd, tip, path, content, removed, message);
      const push = git(cwd, ['push', '--quiet', resolved.remote, `${commit}:refs/heads/${resolved.branch}`]);
      if (push.ok) return { saved: true, path, removed, warnings: [] };
      const lost = /non-fast-forward|fetch first|rejected|stale info|cannot lock ref/i.test(push.stderr);
      if (!lost || attempt === PUSH_ATTEMPTS) {
        return { saved: false, path, removed: [], warnings: [`the run could not be pushed: ${reason(push)}`] };
      }
      // Another job pushed first: read the branch again and put this run on top.
      pause(250 * attempt + Math.floor(Math.random() * 250));
      tip = fetchTip(cwd, resolved, session.shallow);
    }
  } catch (error) {
    return { saved: false, path, removed: [], warnings: [error instanceof Error ? error.message : String(error)] };
  }
  return { saved: false, path, removed: [], warnings: [] };
}
