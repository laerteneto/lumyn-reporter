import { appendFileSync, readFileSync } from 'node:fs';
import { commentMarker } from './summary.js';

type Env = Record<string, string | undefined>;

/** What `lumyn comment` did with the pull request. */
export type CommentResult = { action: 'created' | 'updated'; url?: string };

/** The number of the pull request the GitHub Actions run belongs to, from the event that started it. */
export function githubPullRequest(env: Env = process.env): number | undefined {
  if (!env.GITHUB_EVENT_PATH) return undefined;
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) as {
      pull_request?: { number?: number };
      issue?: { number?: number; pull_request?: unknown };
    };
    const number = event.pull_request?.number ?? (event.issue?.pull_request ? event.issue.number : undefined);
    return typeof number === 'number' ? number : undefined;
  } catch {
    return undefined;
  }
}

/** Adds the text to the summary page of the GitHub Actions job. Returns false outside GitHub Actions. */
export function writeJobSummary(markdown: string, env: Env = process.env): boolean {
  if (!env.GITHUB_STEP_SUMMARY) return false;
  appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  return true;
}

export interface GitHubCommentOptions {
  /** The comment, starting with the {@link commentMarker} of `key`. */
  body: string;
  /** Each key keeps one comment, updated on every run. */
  key: string;
  pullRequest: number;
  /** `owner/name`. */
  repository: string;
  token: string;
  /** Default: `https://api.github.com` (GitHub Enterprise Server sets `GITHUB_API_URL`). */
  apiUrl?: string;
  /** For tests. */
  fetch?: typeof fetch;
}

const MAX_PAGES = 30;

/**
 * Creates the Lumyn comment on a pull request, or updates the one an earlier run left (found by its hidden marker),
 * so the pull request always shows the latest run and never a pile of old ones. Throws with a readable message when
 * GitHub refuses.
 */
export async function postGitHubComment(options: GitHubCommentOptions): Promise<CommentResult> {
  const call = options.fetch ?? fetch;
  let api = options.apiUrl ?? 'https://api.github.com';
  while (api.endsWith('/')) api = api.slice(0, -1);
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${options.token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'lumyn',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const request = async (method: string, url: string, body?: unknown) => {
    const response = await call(url, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => undefined)) as unknown;
    if (!response.ok) {
      const message = (data as { message?: string } | undefined)?.message ?? response.statusText;
      throw new Error(`GitHub answered ${response.status} to ${method} ${url}: ${message}${explain(response.status)}`);
    }
    return data;
  };

  const marker = commentMarker(options.key);
  const issue = `${api}/repos/${options.repository}/issues`;
  let existing: number | undefined;
  for (let page = 1; page <= MAX_PAGES && existing === undefined; page++) {
    const comments = (await request(
      'GET',
      `${issue}/${options.pullRequest}/comments?per_page=100&page=${page}`,
    )) as Array<{ id: number; body?: string }>;
    existing = comments.find((comment) => comment.body?.startsWith(marker))?.id;
    if (comments.length < 100) break;
  }

  const saved = (
    existing === undefined
      ? await request('POST', `${issue}/${options.pullRequest}/comments`, { body: options.body })
      : await request('PATCH', `${issue}/comments/${existing}`, { body: options.body })
  ) as { html_url?: string } | undefined;
  return {
    action: existing === undefined ? 'created' : 'updated',
    ...(saved?.html_url ? { url: saved.html_url } : {}),
  };
}

function explain(status: number): string {
  if (status === 401) return '. The token is missing or no longer valid.';
  if (status === 403 || status === 404) {
    return (
      '. The token cannot write to this pull request: give the job `permissions: pull-requests: write`. Pull ' +
      'requests from forks get a read-only token, so they only have the job summary.'
    );
  }
  return '';
}
