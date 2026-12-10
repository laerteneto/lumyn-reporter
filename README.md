# Lumyn

[![CI](https://github.com/laerteneto/lumyn-reporter/actions/workflows/ci.yml/badge.svg)](https://github.com/laerteneto/lumyn-reporter/actions/workflows/ci.yml)

Lumyn is a test report that tells you **why** your tests failed. Anyone on the team can read the summary, and
developers and QA get everything they need to debug. The report is a single HTML file you open with a double click,
no server needed.

> **Status: early development.** The packages are not on npm yet. The product vision and roadmap are in
> [PLAN.md](PLAN.md).

## What you get

- A summary anyone can read: pass rate, how many tests failed, were flaky or skipped, how long the run took, and the
  failures at a glance.
- A release answer at the top: a traffic light (ready, release with care, not ready) with its reasons and a health
  score where blocker and critical tests count more. The rules are yours to set, and `lumyn gate` can fail the CI
  build on red.
- Quarantine for known failures: list a test in `lumyn.quarantine.json` and it keeps running and showing in the
  report, but stops counting in the health score and the traffic light until it is fixed or a date you set.
- The reason behind each failure in plain words (assertion, element not found, application error, network,
  timeout). Failures with the same cause are grouped, so one bug that breaks ten tests shows up once.
- Failures ready for your own AI assistant: a "Copy for AI" button on each failure and a `failures.md` file next to
  the report, with the error, the code, the last steps, the console and the history. Lumyn itself calls no AI.
- A likely cause and a suggested fix for each failure, and the test habits that make tests slow or flaky (fixed
  waits, brittle selectors). Both come from fixed rules that run on your machine, with no AI.
- Detail for debugging: one timeline per test with each command or action as a step (grouped by hook), the
  requests the application made, the browser console, uncaught exceptions and screenshots in the order they
  happened, plus the code around the failing line, videos and Playwright traces.
- A replay of each failed Cypress or Playwright test: the page as it was, played back inside the report step by
  step. It is a recording of the HTML, not a video, so it is small and stays on your machine.
- Flaky tests found automatically, with every retry shown as an attempt.
- History between runs: new failures, fixed tests, the pass-rate trend, a flaky score per test and tests that got
  slower, compared with the last run or any older one you pick in the report. It works locally out of the box and
  can be kept in CI.
- Test metadata: severity, owner, description, links to issues and test cases, parameters of data-driven tests,
  epic, feature and story, custom steps, attachments and your own environment values.
- Search and filters (status, tag, feature, severity, browser, failure reason), plus charts for the slowest tests
  and results by tag and by feature.
- One report for everything: results from parallel CI machines and from different frameworks can be merged.
- Made for GitHub Actions: the report shows the branch, the commit and a link to the build, `lumyn comment` posts a
  summary on the pull request, and the history can live in a branch of your repository. Other CI providers aren't
  tested yet: [docs/other-ci-providers.md](docs/other-ci-providers.md) has examples to start from.
- English and Portuguese, light and dark theme, links to any test, keyboard shortcuts (`/`, `j`/`k`, `f`, `Esc`).

## Frameworks

Lumyn works like Allure: a shared core plus a small adapter for each framework. End-to-end or unit tests, every
adapter produces the same report.

| Framework        | Package             | Docs                                                 |
| ---------------- | ------------------- | ---------------------------------------------------- |
| Cypress 16+      | `@lumyn/cypress`    | [packages/cypress](packages/cypress/README.md)       |
| Playwright 1.42+ | `@lumyn/playwright` | [packages/playwright](packages/playwright/README.md) |
| Jest 29+         | `@lumyn/jest`       | [packages/jest](packages/jest/README.md)             |
| Vitest 5+        | `@lumyn/vitest`     | [packages/vitest](packages/vitest/README.md)         |

Supported browsers are Chrome, Edge, Firefox, WebKit (Safari's engine) and Electron. Your tests can be written in
JavaScript or TypeScript. Lumyn needs Node.js 22 or later. The core package, [`@lumyn/core`](packages/lumyn/README.md), contains the report generator
and the `lumyn` CLI.

## Repository layout

| Folder                                                 | Published as                          | What it is                                                   |
| ------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------ |
| [`packages/lumyn`](packages/lumyn)                     | `@lumyn/core`                         | Core: results format, report generator, report UI and CLI    |
| [`packages/cypress`](packages/cypress)                 | `@lumyn/cypress`                      | Cypress 16+ adapter (plugin and support file)                |
| [`packages/playwright`](packages/playwright)           | `@lumyn/playwright`                   | Playwright adapter (reporter)                                |
| [`packages/jest`](packages/jest)                       | `@lumyn/jest`                         | Jest adapter (reporter and optional API)                     |
| [`packages/vitest`](packages/vitest)                   | `@lumyn/vitest`                       | Vitest adapter (reporter and optional API)                   |
| [`packages/schema`](packages/schema)                   | not published (part of `@lumyn/core`) | Types of the results format, shared by every adapter         |
| [`packages/report`](packages/report)                   | not published (part of `@lumyn/core`) | React UI, built into one self-contained HTML file            |
| [`examples/shop-app`](examples/shop-app)               |                                       | Small web shop used by the Cypress and Playwright demos      |
| [`examples/cypress-demo`](examples/cypress-demo)       |                                       | Cypress tests that pass, fail, are flaky or skipped          |
| [`examples/playwright-demo`](examples/playwright-demo) |                                       | The same scenarios in Playwright (Chromium, Firefox, WebKit) |
| [`examples/unit-shop`](examples/unit-shop)             |                                       | Cart logic (with bugs on purpose) for the unit-test demos    |
| [`examples/jest-demo`](examples/jest-demo)             |                                       | Jest demo with TypeScript and JavaScript tests               |
| [`examples/vitest-demo`](examples/vitest-demo)         |                                       | Vitest demo with TypeScript and JavaScript tests             |

## Development

```bash
pnpm install
pnpm build              # report UI, then lumyn, then the adapters
pnpm test               # unit tests (Vitest) for the core and the four adapters
pnpm test:ui            # opens a generated report from disk in Chromium, Firefox and WebKit (after pnpm build)
pnpm typecheck          # TypeScript in every package and demo, JavaScript demo files included
pnpm lint               # ESLint
pnpm format             # Prettier (CI runs format:check)
pnpm lint:md            # markdownlint
pnpm check              # all of the above
pnpm demo:cypress       # writes examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright    # writes examples/playwright-demo/lumyn-report/index.html
pnpm demo:jest          # writes examples/jest-demo/lumyn-report/index.html
pnpm demo:vitest        # writes examples/vitest-demo/lumyn-report/index.html
pnpm demo:merged        # all demos in one report: examples/merged-report/index.html
pnpm verify:demos       # checks each demo report against its lumyn.expected.json
pnpm bench:report       # report for a synthetic suite of 5,000 tests: prints sizes and where to open it
pnpm bench:overhead     # run time of each demo with and without Lumyn (--extra 100 adds tests)
pnpm dev:report         # report UI with hot reload, using packages/report/dev/sample-report.json
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) first runs the checks above and validates the commit
messages. Then it runs the Cypress demo on Electron, Chrome, Edge, Firefox and WebKit, the Playwright demo on
Chromium, Firefox and WebKit, and the Jest and Vitest demos (Jest also on its oldest supported version, 29). Each
report is verified, a generated report is opened from disk in the three browser engines, and a merged report of all
the demos is kept as a build artifact. When a push or pull request only changes documentation (Markdown files,
licenses, issue templates), the demos are skipped and only the checks and the commit messages run.

## Contributing

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), for example
  `feat(cypress): add cy.lumynStep` or `fix(report): keep filters on reload`. Suggested scopes: `lumyn`, `cypress`,
  `playwright`, `report`, `schema`, `demo`, `ci`, `deps`, `release`.
- Pull requests are squash-merged and their branch is deleted after the merge. A pull request with several commits
  becomes one commit named after the pull request, so give it a Conventional Commits title too.
- `pnpm install` sets up the Git hooks (Husky). Before each commit the staged files are linted and formatted
  (lint-staged), the commit message is validated (commitlint), and `pnpm typecheck` and `pnpm test` run before each
  push.
- The demos mix JavaScript and TypeScript on purpose. Please keep both languages covered when you add tests.

## Repository automation

- [Dependabot](.github/dependabot.yml) opens grouped dependency updates every Monday morning (Playwright, lint
  tools, other minor and patch updates, GitHub Actions) and security fixes as soon as an alert shows up. When
  `@playwright/test` is updated, also update the tag of the Playwright Docker image in
  [ci.yml](.github/workflows/ci.yml). The Playwright jobs keep failing until both match.
- [CodeQL](.github/workflows/codeql.yml) checks the code and the workflows for security problems on every push and
  pull request, and once a week.
- The [labeler](.github/labeler.yml) adds labels to pull requests based on the files they change (`cypress`,
  `playwright`, `jest`, `vitest`, `lumyn`, `report`, `docs`, `ci`, `deps` and so on).
- Issue forms and the pull request template are in [.github](.github).
- The `lumyn-history` branch holds the run history of the merged CI report (`--history-storage git`). It is data,
  not code: don't merge or delete it.

## Releasing

The five published packages (`@lumyn/core` and the four adapters) always share the same version. Releases are made by
[release-please](https://github.com/googleapis/release-please) in the [release workflow](.github/workflows/release.yml):

1. Every push to `main` updates a release pull request with the next version and the `CHANGELOG.md`,
   both worked out from the Conventional Commits since the last release. `fix` bumps the patch version and `feat`
   the minor one. While the version is below 1.0.0, a breaking change also bumps only the minor version.
   `docs`, `ci` and `chore` commits don't make a release.
2. Merging that pull request creates the tag and the GitHub release, then builds, tests and publishes the five
   packages to npm with npm's trusted publishing: npm checks that the package comes from this repository's release
   workflow, so there is no npm token to keep, and each version gets provenance. Nothing is published before the
   merge.

The release pull request is opened by GitHub Actions, so the CI checks don't run on it (GitHub's rule for pull
requests opened with the workflow token). They run on `main` after the merge, as for any other commit.

One-time setup: in the repository's Settings › Actions › General, allow GitHub Actions to create pull requests. On
npmjs.com, in the settings of each of the five packages, add a trusted publisher for GitHub Actions with the
repository `laerteneto/lumyn-reporter` and the workflow `release.yml`, and allow it to publish.
