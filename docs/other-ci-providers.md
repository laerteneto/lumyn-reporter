# Other CI providers (not tested)

Lumyn is tested and supported on **GitHub Actions** only. Every example in the package READMEs is for it, and the
project's own CI runs them there.

The examples below are for other providers. **None of them has been tested.** They come from each provider's
documentation and are here as a starting point: you may have to adjust them. Supporting these providers properly is
on the roadmap for later (see [Other CI providers](../PLAN.md#other-ci-providers) in PLAN.md). If you get one of them working, or find
a mistake, please open an issue.

## What works and what doesn't

Lumyn runs inside your test framework and only writes files (`lumyn-results/` and `lumyn-report/`), so the report
itself should be the same on any CI. Outside GitHub Actions:

- The report header has no branch, commit or link to the build. Lumyn only reads those from GitHub Actions.
- `lumyn comment` only posts on GitHub pull requests. On other providers it prints the summary, which you can send
  wherever you like.
- The `git` history storage saves runs only when the `CI` environment variable is set. Most providers set it, but
  check yours. If it doesn't, set `CI=true` in the job, or pass `push: true` in the adapter's `history` option.
- A new code branch starts from the history of the default branch. Lumyn finds it from the remote (`origin/HEAD`),
  then tries `main` and `master`. If yours is different, set `baseBranch` in the `history` option.

## Keeping the report as an artifact

```yaml
# GitLab CI (not tested)
e2e:
  script: npx playwright test
  artifacts:
    when: always
    expose_as: Lumyn report
    paths: [lumyn-report/]
```

On Jenkins, archive the folder with `archiveArtifacts artifacts: 'lumyn-report/**', allowEmptyArchive: true`. If you
open it through the _HTML Publisher_ plugin, Jenkins' default Content Security Policy blocks JavaScript and the page
stays blank (this happens with other single-page reports too). The best fix is to set up a
[Resource Root URL](https://www.jenkins.io/doc/book/security/user-content/#resource-root-url), which serves those
files from a separate domain without that restriction. You can also download the artifact and open it on your
machine. Relaxing `hudson.model.DirectoryBrowserSupport.CSP` works as well, but it weakens Jenkins' protection for
every archived file.

## Letting the CI push the history

With `history: { storage: 'git' }` the CI has to push to your repository (see "Keeping the history in your
repository" in the [`@lumyn/core` README](../packages/lumyn/README.md)).

**GitLab CI.** The job token can't push by default. Create a project access token with the `write_repository` scope,
save it as a masked CI/CD variable (here `LUMYN_PUSH_TOKEN`) and point `origin` to it before the tests:

```yaml
# GitLab CI (not tested)
e2e:
  before_script:
    - git remote set-url origin "https://lumyn:${LUMYN_PUSH_TOKEN}@${CI_SERVER_HOST}/${CI_PROJECT_PATH}.git"
  script: npx playwright test
```

**Bitbucket Pipelines** can push to the repository it runs in, so `storage: 'git'` should work without extra setup
unless a branch restriction blocks it.

**Jenkins.** Use the credentials the job already uses to check out the code, and make sure the remote `origin`
accepts pushes with them (for example with an SSH agent or an HTTPS URL that carries the credentials).

## Keeping the history in the CI cache

With `history: { storage: 'local' }`, keep the `.lumyn` folder in the CI cache:

```yaml
# GitLab CI (not tested)
e2e:
  script: npx playwright test
  cache:
    key: lumyn-history-$CI_COMMIT_REF_SLUG
    paths: [.lumyn/]
    when: always
```

```yaml
# CircleCI (not tested)
- restore_cache:
    keys:
      - lumyn-history-{{ .Branch }}-
      - lumyn-history-main-
- run: npx playwright test
- save_cache:
    key: lumyn-history-{{ .Branch }}-{{ .BuildNum }}
    paths: [.lumyn]
    when: always
```

```yaml
# Azure DevOps (not tested)
- task: Cache@2
  inputs:
    key: 'lumyn-history | "$(Build.SourceBranchName)" | "$(Build.BuildId)"'
    restoreKeys: 'lumyn-history | "$(Build.SourceBranchName)"'
    path: .lumyn
- script: npx jest
```

On Jenkins the workspace usually stays between builds of the same job, so the local file should keep working.

## Publishing the latest report

```yaml
# GitLab Pages (not tested). `e2e` is the job that runs the tests and keeps `lumyn-report/` as an artifact.
pages:
  stage: deploy
  needs: [e2e]
  script: mv lumyn-report public
  artifacts:
    paths: [public]
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: always
```

Pages sites are often public: check who can see them before publishing screenshots of your application.
