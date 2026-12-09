import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import type {
  LumynAttachment,
  LumynEnvironment,
  LumynReplay,
  LumynRunInfo,
  LumynSpecResult,
  LumynStatus,
} from '@lumyn/schema';
import { stableId, toPosix } from './ids.js';
import { encodeReplay, isPlayable, type ReplayEvent } from './replay.js';

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.zip': 'application/zip',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.html': 'text/html',
};

export function contentTypeOf(file: string): string {
  return CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

function extensionOf(contentType: string): string {
  const entry = Object.entries(CONTENT_TYPES).find(([, type]) => type === contentType);
  return entry?.[0] ?? '.bin';
}

/** Makes a file name safe for any OS and for URLs. */
export function safeFileName(name: string): string {
  return name
    .replace(/[^\w.-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-(?=\.\w+$)/g, '');
}

/** Maps framework-specific states to Lumyn statuses. */
export function normalizeStatus(state: string | undefined): LumynStatus {
  switch (state) {
    case 'passed':
    case 'failed':
    case 'pending':
    case 'skipped':
      return state;
    case 'timedOut':
    case 'interrupted':
      return 'failed';
    default:
      return 'skipped';
  }
}

/** Detects the CI provider from environment variables. */
export function detectCi(env: NodeJS.ProcessEnv = process.env): LumynEnvironment['ci'] {
  if (env.GITHUB_ACTIONS) {
    return {
      provider: 'GitHub Actions',
      buildUrl:
        env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID
          ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
          : undefined,
      branch: env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME,
      commit: env.GITHUB_SHA,
    };
  }
  if (env.GITLAB_CI) {
    return {
      provider: 'GitLab CI',
      buildUrl: env.CI_JOB_URL,
      branch: env.CI_COMMIT_REF_NAME,
      commit: env.CI_COMMIT_SHA,
    };
  }
  if (env.JENKINS_URL) {
    return { provider: 'Jenkins', buildUrl: env.BUILD_URL, branch: env.GIT_BRANCH, commit: env.GIT_COMMIT };
  }
  if (env.CIRCLECI) {
    return { provider: 'CircleCI', buildUrl: env.CIRCLE_BUILD_URL, branch: env.CIRCLE_BRANCH, commit: env.CIRCLE_SHA1 };
  }
  if (env.TF_BUILD) {
    return {
      provider: 'Azure DevOps',
      buildUrl:
        env.SYSTEM_COLLECTIONURI && env.SYSTEM_TEAMPROJECT && env.BUILD_BUILDID
          ? `${env.SYSTEM_COLLECTIONURI}${env.SYSTEM_TEAMPROJECT}/_build/results?buildId=${env.BUILD_BUILDID}`
          : undefined,
      branch: env.SYSTEM_PULLREQUEST_SOURCEBRANCH || env.BUILD_SOURCEBRANCHNAME,
      commit: env.BUILD_SOURCEVERSION,
    };
  }
  if (env.BITBUCKET_BUILD_NUMBER) {
    return {
      provider: 'Bitbucket Pipelines',
      buildUrl:
        env.BITBUCKET_GIT_HTTP_ORIGIN &&
        `${env.BITBUCKET_GIT_HTTP_ORIGIN}/addon/pipelines/home#!/results/${env.BITBUCKET_BUILD_NUMBER}`,
      branch: env.BITBUCKET_BRANCH,
      commit: env.BITBUCKET_COMMIT,
    };
  }
  if (env.BUILDKITE) {
    return {
      provider: 'Buildkite',
      buildUrl: env.BUILDKITE_BUILD_URL,
      branch: env.BUILDKITE_BRANCH,
      commit: env.BUILDKITE_COMMIT,
    };
  }
  if (env.TEAMCITY_VERSION) {
    return { provider: 'TeamCity', branch: env.BRANCH_NAME, commit: env.BUILD_VCS_NUMBER };
  }
  if (env.CI) return { provider: 'CI' };
  return undefined;
}

/**
 * Writes results in the Lumyn format. Every adapter uses it, so the files on disk are always the same:
 * `spec-<id>.json`, `run-<id>.json` and `attachments/<scope>/…`.
 */
export class ResultsWriter {
  readonly resultsDir: string;
  readonly attachmentsDir: string;
  private counter = 0;
  /** Makes attachment names unique across machines, so results folders can be merged. */
  private readonly prefix = randomBytes(3).toString('hex');

  constructor(resultsDir: string) {
    this.resultsDir = resultsDir;
    this.attachmentsDir = join(resultsDir, 'attachments');
  }

  /** Creates the results directory, deleting previous results when `clean` is true. */
  prepare(clean = true): void {
    if (clean) rmSync(this.resultsDir, { recursive: true, force: true });
    mkdirSync(this.resultsDir, { recursive: true });
  }

  private target(scope: string, name: string) {
    const folder = stableId(scope);
    mkdirSync(join(this.attachmentsDir, folder), { recursive: true });
    this.counter += 1;
    const fileName = `${this.prefix}-${this.counter}-${safeFileName(name)}`;
    return {
      file: join(this.attachmentsDir, folder, fileName),
      path: toPosix(join('attachments', folder, fileName)),
    };
  }

  /** Copies a file produced by the framework (screenshot, video, trace…) into the results. */
  copyAttachment(
    source: string,
    scope: string,
    meta: Partial<Pick<LumynAttachment, 'name' | 'contentType' | 'takenAt' | 'width' | 'height'>> = {},
  ): LumynAttachment | undefined {
    if (!existsSync(source)) return undefined;
    const { file, path } = this.target(scope, basename(source));
    copyFileSync(source, file);
    return {
      name: meta.name ?? basename(source),
      path,
      contentType: meta.contentType ?? contentTypeOf(source),
      takenAt: meta.takenAt,
      width: meta.width,
      height: meta.height,
    };
  }

  /** Writes in-memory content (e.g. a Playwright attachment `body`) as a file. */
  writeAttachment(content: Buffer | string, name: string, contentType: string, scope: string): LumynAttachment {
    const fileName = extname(name) ? name : `${name}${extensionOf(contentType)}`;
    const { file, path } = this.target(scope, fileName);
    writeFileSync(file, content);
    return { name, path, contentType };
  }

  /**
   * Writes a recording of the page (rrweb events) as a script file the report can load. Returns nothing when the
   * events cannot be played (no snapshot of the page among them).
   */
  writeReplay(events: ReplayEvent[], scope: string, truncated = false): LumynReplay | undefined {
    if (!isPlayable(events)) return undefined;
    const { file, path } = this.target(scope, 'replay.js');
    const id = `${this.prefix}-${this.counter}`;
    writeFileSync(file, encodeReplay(id, events));
    const startedAt = events[0].timestamp;
    return {
      id,
      path,
      startedAt,
      durationMs: Math.max(0, events[events.length - 1].timestamp - startedAt),
      events: events.length,
      truncated: truncated || undefined,
    };
  }

  writeSpec(spec: LumynSpecResult): void {
    mkdirSync(this.resultsDir, { recursive: true });
    writeFileSync(join(this.resultsDir, `spec-${spec.id}.json`), JSON.stringify(spec));
  }

  writeRun(run: LumynRunInfo): void {
    mkdirSync(this.resultsDir, { recursive: true });
    writeFileSync(join(this.resultsDir, `run-${run.runId}.json`), JSON.stringify(run));
  }
}
