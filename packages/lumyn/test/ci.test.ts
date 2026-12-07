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

  it('reads Jenkins, GitLab, Azure DevOps, Bitbucket, Buildkite and TeamCity', () => {
    expect(detectCi({ JENKINS_URL: 'https://ci', BUILD_URL: 'https://ci/job/1', GIT_BRANCH: 'dev' })).toMatchObject({
      provider: 'Jenkins',
      buildUrl: 'https://ci/job/1',
      branch: 'dev',
    });
    expect(detectCi({ GITLAB_CI: 'true', CI_JOB_URL: 'https://gl/j/1' })?.provider).toBe('GitLab CI');
    expect(
      detectCi({
        TF_BUILD: 'True',
        SYSTEM_COLLECTIONURI: 'https://dev.azure.com/acme/',
        SYSTEM_TEAMPROJECT: 'shop',
        BUILD_BUILDID: '7',
        BUILD_SOURCEBRANCHNAME: 'main',
      }),
    ).toMatchObject({
      provider: 'Azure DevOps',
      buildUrl: 'https://dev.azure.com/acme/shop/_build/results?buildId=7',
      branch: 'main',
    });
    expect(detectCi({ BITBUCKET_BUILD_NUMBER: '3', BITBUCKET_BRANCH: 'main' })).toMatchObject({
      provider: 'Bitbucket Pipelines',
      branch: 'main',
    });
    expect(detectCi({ BUILDKITE: 'true', BUILDKITE_BUILD_URL: 'https://bk/1' })?.buildUrl).toBe('https://bk/1');
    expect(detectCi({ TEAMCITY_VERSION: '2026.1' })?.provider).toBe('TeamCity');
  });

  it('falls back to a generic CI, and nothing locally', () => {
    expect(detectCi({ CI: 'true' })).toEqual({ provider: 'CI' });
    expect(detectCi({})).toBeUndefined();
  });
});
