import { describe, expect, it } from 'vitest';
import { detectCi } from '../src/index.js';

describe('detectCi', () => {
  it('reads GitHub Actions', () => {
    expect(
      detectCi({
        GITHUB_ACTIONS: 'true',
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_REPOSITORY: 'acme/shop',
        GITHUB_RUN_ID: '42',
        GITHUB_REF_NAME: 'main',
        GITHUB_SHA: 'abc123',
      }),
    ).toEqual({
      provider: 'GitHub Actions',
      buildUrl: 'https://github.com/acme/shop/actions/runs/42',
      branch: 'main',
      commit: 'abc123',
    });
  });

  it('treats any other CI as a generic one, without branch, commit or build link', () => {
    expect(detectCi({ CI: 'true', GITLAB_CI: 'true', CI_JOB_URL: 'https://gl/j/1' })).toEqual({ provider: 'CI' });
    expect(detectCi({ JENKINS_URL: 'https://ci', BUILD_URL: 'https://ci/job/1' })).toBeUndefined();
  });

  it('falls back to a generic CI, and nothing locally', () => {
    expect(detectCi({ CI: 'true' })).toEqual({ provider: 'CI' });
    expect(detectCi({})).toBeUndefined();
  });
});
