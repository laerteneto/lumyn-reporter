# Lumyn

[![CI](https://github.com/laerteneto/lumyn-reporter/actions/workflows/ci.yml/badge.svg)](https://github.com/laerteneto/lumyn-reporter/actions/workflows/ci.yml)

**Lumyn is the test report that explains _why_ tests fail** — clear enough for anyone on the team, deep enough
for developers and QA to debug. One self-contained HTML file: open it with a double click, no server.

> **Status: early development.** The packages are not published to npm yet. See [PLAN.md](PLAN.md) for the
> product vision and roadmap.

## Highlights

- **Summary anyone can read**: pass rate, failed / flaky / skipped, duration, failures at a glance
- **Why it failed**: every failure classified in plain language — assertion, element not found, application
  error, network, timeout — and failures with the same cause grouped together
- **Deep debugging**: every command/action as a step (grouped by hook), errors with the code frame of the failing
  line, screenshots per attempt, videos, Playwright traces, browser console and uncaught exceptions
- **Flaky tests**: retries shown as attempts, flaky tests detected automatically
- **History**: what changed since the last run (new failures, fixed), pass-rate trend, flaky score and tests that
  became slower — kept locally by default, easy to keep in CI
- **Metadata**: severity, owner, description, issue / test-case links, parameters of data-driven tests,
  epic › feature › story, custom steps and attachments, plus your own environment values
- **Filters and charts**: search, status, tag, feature, severity, browser and failure reason; slowest tests,
  results by tag and by feature
- **One report for everything**: merge results from parallel CI machines and from different frameworks
- **Any CI**: GitHub Actions, GitLab, Jenkins, Azure DevOps, CircleCI, Bitbucket… (branch, commit and build link
  detected automatically)
- English and Portuguese, light and dark theme, deep links, keyboard shortcuts (`/`, `j`/`k`, `f`, `Esc`)

## Frameworks

Like Allure, Lumyn has one shared core and a thin adapter per framework — end-to-end and unit tests, every adapter
produces the same report.

| Framework   | Package                     | Docs                                                 |
| ----------- | --------------------------- | ---------------------------------------------------- |
| Cypress 16+ | `cypress-lumyn-reporter`    | [packages/cypress](packages/cypress/README.md)       |
| Playwright  | `playwright-lumyn-reporter` | [packages/playwright](packages/playwright/README.md) |
| Jest 29+    | `jest-lumyn-reporter`       | [packages/jest](packages/jest/README.md)             |
| Vitest 5+   | `vitest-lumyn-reporter`     | [packages/vitest](packages/vitest/README.md)         |

Browsers: Chrome, Edge, Firefox, WebKit (Safari) and Electron. Test projects in JavaScript or TypeScript.
The core package [`lumyn`](packages/lumyn/README.md) brings the report generator and the `lumyn` CLI.

## Repository layout

| Package                                                | Published as                      | Description                                                           |
| ------------------------------------------------------ | --------------------------------- | --------------------------------------------------------------------- |
| [`packages/lumyn`](packages/lumyn)                     | `lumyn`                           | **Core**: results format, report generator, report UI and `lumyn` CLI |
| [`packages/cypress`](packages/cypress)                 | `cypress-lumyn-reporter`          | Cypress 16+ adapter (plugin + support file)                           |
| [`packages/playwright`](packages/playwright)           | `playwright-lumyn-reporter`       | Playwright adapter (reporter)                                         |
| [`packages/jest`](packages/jest)                       | `jest-lumyn-reporter`             | Jest adapter (reporter + optional API)                                |
| [`packages/vitest`](packages/vitest)                   | `vitest-lumyn-reporter`           | Vitest adapter (reporter + optional API)                              |
| [`packages/schema`](packages/schema)                   | — (private, bundled into `lumyn`) | Versioned, framework-agnostic results types                           |
| [`packages/report`](packages/report)                   | — (private, bundled into `lumyn`) | React UI, built into one self-contained HTML file                     |
| [`examples/shop-app`](examples/shop-app)               | —                                 | Demo app shared by both demos                                         |
| [`examples/cypress-demo`](examples/cypress-demo)       | —                                 | Passing, failing, flaky and skipped Cypress tests                     |
| [`examples/playwright-demo`](examples/playwright-demo) | —                                 | Same scenarios in Playwright (Chromium, Firefox, WebKit)              |
| [`examples/unit-shop`](examples/unit-shop)             | —                                 | Cart logic shared by the unit-test demos (bugs on purpose)            |
| [`examples/jest-demo`](examples/jest-demo)             | —                                 | Jest demo (TypeScript and JavaScript tests)                           |
| [`examples/vitest-demo`](examples/vitest-demo)         | —                                 | Vitest demo (TypeScript and JavaScript tests)                         |

## Development

```bash
pnpm install
pnpm build              # report UI → lumyn → adapters
pnpm test               # unit tests (Vitest): core and the four adapters
pnpm typecheck          # TypeScript in every package and demo (incl. the JavaScript demo spec)
pnpm lint               # ESLint (TypeScript, React hooks, Node and browser code)
pnpm format             # Prettier (format:check in CI)
pnpm lint:md            # markdownlint
pnpm check              # all of the above
pnpm demo:cypress       # → examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright    # → examples/playwright-demo/lumyn-report/index.html
pnpm demo:jest          # → examples/jest-demo/lumyn-report/index.html
pnpm demo:vitest        # → examples/vitest-demo/lumyn-report/index.html
pnpm demo:merged        # all demos in one report → examples/merged-report/index.html
pnpm verify:demos       # checks the demo reports against lumyn.expected.json
pnpm dev:report         # report UI with hot reload (packages/report/dev/sample-report.json)
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs the quality gates and checks commit messages, then the Cypress demo on
Electron, Chrome, Edge, Firefox and WebKit, the Playwright demo on Chromium, Firefox and WebKit and the Jest and
Vitest demos, verifies
every report and publishes one merged report as an artifact.

## Contributing

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), e.g.
  `feat(cypress): add cy.lumynStep` or `fix(report): keep filters on reload`. Suggested scopes: `lumyn`, `cypress`,
  `playwright`, `report`, `schema`, `demo`, `ci`, `deps`, `release`.
- Git hooks (Husky, installed by `pnpm install`): `pre-commit` lints and formats the staged files (lint-staged),
  `commit-msg` validates the message (commitlint), `pre-push` runs `pnpm typecheck` and `pnpm test`.
- The demos mix JavaScript and TypeScript on purpose: keep both languages covered when adding specs.

## Repository automation

- **Dependabot** ([dependabot.yml](.github/dependabot.yml)) opens grouped dependency PRs on Monday mornings
  (Playwright, lint tooling, other minor/patch updates, GitHub Actions) and security fixes as soon as an alert
  appears. When `@playwright/test` changes, bump the Playwright Docker image tag in
  [ci.yml](.github/workflows/ci.yml) too — the Playwright jobs fail until they match.
- **CodeQL** ([codeql.yml](.github/workflows/codeql.yml)) scans the code and the workflows on every push, pull
  request and weekly.
- **Labeler** ([labeler.yml](.github/labeler.yml)) labels pull requests by package (`cypress`, `playwright`, `jest`,
  `vitest`, `lumyn`, `report`, `docs`, `ci`, `deps`…).
- Issue forms and a pull request template live in [.github](.github).
