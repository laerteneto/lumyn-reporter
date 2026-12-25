# Lumyn

[![CI](https://github.com/laerteneto/lumyn-reporter/actions/workflows/ci.yml/badge.svg)](https://github.com/laerteneto/lumyn-reporter/actions/workflows/ci.yml)

Lumyn is a test report that tells you **why** your tests failed. Anyone on the team can read the summary, and
developers and QA get everything they need to debug. The report is a single HTML file you open with a double click,
no server needed.

![The overview of a Lumyn report: the release verdict and the health score at the top, the counts of the run, the release checks, what changed since the last run and the failures](docs/images/overview.png)

## Quick start

Install the adapter for your test framework and register it as its README shows (a few lines of config):

```bash
npm i -D @lumyn/cypress      # or @lumyn/playwright, @lumyn/webdriverio, @lumyn/jest, @lumyn/vitest
```

- [Cypress](packages/cypress/README.md#install)
- [Playwright](packages/playwright/README.md#install)
- [WebdriverIO](packages/webdriverio/README.md#install)
- [Jest](packages/jest/README.md#install)
- [Vitest](packages/vitest/README.md#install)

Run your tests as usual, then open `lumyn-report/index.html`.

> **Status: 0.x.** The packages are on npm, and options may still change between minor versions. The roadmap is in
> [PLAN.md](PLAN.md).

## What you get

- A release answer first, that anyone can read: a traffic light (ready, release with care, not ready) and a health
  score where blocker and critical tests count more, explained in the report. Under it, the run in numbers (passed,
  flaky, failed and skipped, each test counted once, so they always add up to the total), the pass rate and the
  duration, and the reasons behind the verdict. The rules are yours to set, and `lumyn gate` can fail the CI build
  on red.
- A run you can share with people who will never open the report: the "Export" button gives you a summary in PDF (the
  verdict, what changed and the main failures, normally in one or two pages) and every test in a CSV file for Excel or
  Google Sheets. Both are made inside the HTML file, with no server and no account. See
  [Exporting to PDF and CSV](packages/lumyn/README.md#exporting-to-pdf-and-csv).
- Your test data stays where the tests ran. There is no account, no server and no AI service: the report is one
  HTML file you open with a double click, attach to a CI build or publish on GitHub Pages. Lumyn sends something
  only when you ask it to, like `lumyn comment` posting a summary on your pull request or the `git` history storage
  pushing to your own repository.
- Quarantine for known failures: list a test in `lumyn.quarantine.json` and it keeps running and showing in the
  report, in grey and apart from the failures that count, but stops counting in the health score and the traffic
  light until it is fixed or a date you set. A failure is never hidden, only set apart.
- The reason behind each failure in plain words (assertion, element not found, application error, network,
  timeout). Failures with the same cause are grouped, so one bug that breaks ten tests shows up once.
- Failures ready for your own AI assistant: a "Copy for AI" button on each failure and a `failures.md` file next to
  the report, with the error, the code, the last steps, the console and the history. Lumyn itself calls no AI.
- A likely cause and a suggested fix for each failure, and the test habits that make tests slow or flaky (fixed
  waits, brittle selectors). Both come from fixed rules that run on your machine, with no AI.
- Detail for debugging, starting with the error: the code around the failing line, the stack trace with the
  project's first frame marked, and one timeline per test with each command or action as a step (grouped by hook),
  the requests the application made, the browser console, uncaught exceptions and screenshots in the order they
  happened, plus videos and Playwright traces. A test skipped because a hook failed says which test it was.
- A replay of each failed Cypress, Playwright or WebdriverIO test: the page as it was, played back inside the report from the
  step that failed, and step by step. It works in every browser the tests run in (Chrome, Edge, Firefox and WebKit
  with Cypress; Chromium, Firefox and WebKit with Playwright; Chrome, Edge and Firefox with WebdriverIO), and it is free. It is a recording of the HTML, not a
  video, so it is small and stays on your machine.
- Flaky tests found automatically, with every retry shown as an attempt.
- History between runs: new failures, fixed tests, the pass-rate trend, a flaky score per test and tests that got
  slower, compared with the last run or any older one you pick in the report. It works on your machine with no
  setup and can be kept in CI.
- Test metadata: severity, owner, description, links to issues and test cases, parameters of data-driven tests,
  epic, feature and story, custom steps, attachments and your own environment values.
- Search and filters (status, tag, feature, severity, browser, failure reason), plus charts for the slowest tests
  and results by tag and by feature.
- One report for everything: results from parallel CI machines and from different frameworks can be merged.
- Light on your runs: collecting the data added from 0 to about 3% to the run time of the Cypress, Playwright and
  Jest suites measured (Vitest adds about 0.06 ms per test, WebdriverIO about 10 ms per test, nearly all of it the
  replay), and a report of 5,000 tests is one 16 MB file that
  opens in under half a second. Both come from scripts in this repository (`pnpm bench:overhead`,
  `pnpm bench:report`); the measurements are in [docs/history.md](docs/history.md#collection-overhead-measurements) and the
  open risks in [PLAN.md](PLAN.md#risks).
- Made for GitHub Actions: the report shows the branch, the commit and a link to the build, `lumyn comment` posts a
  summary on the pull request, and the history can live in a branch of your repository. The report reads well on a
  phone too, which is where a pull request link is often opened. Other CI providers aren't
  tested yet: [docs/other-ci-providers.md](docs/other-ci-providers.md) has examples to start from.
- Made for everyone who reads it: WCAG 2.2 AA contrast in the light and the dark theme (a browser test measures
  it), the whole report usable with the keyboard, statuses told by shape and not only by colour, and a layout for
  phones. See [Accessibility](packages/lumyn/README.md#accessibility).
- English and Portuguese, light and dark theme, links to any test, keyboard shortcuts (`/`, `j`/`k`, `f`, `Esc`).

## A look at the report

The images come from the demo suite of this repository, which fails on purpose.

A failed test opens on what went wrong: the error, the code around the failing line, and a likely cause with a
suggested fix.

![A failed test in the report: the error with the code around the failing line, then the likely cause and a suggested fix](docs/images/failure.png)

The steps, the requests and the console of a test share one timeline, in the order they happened. This one is in
the dark theme.

![The timeline of a test in the dark theme: steps grouped by hook, with a console warning and a request between them](docs/images/timeline.png)

A E2E test has a replay of the page, which you can play or walk through one step at a
time.

![The replay of a failed test, moving through the steps of the test inside the report](docs/images/replay.gif)

Each test keeps its last runs, with the error of each failure, so you can see when it broke and whether the error
is still the same.

![The last runs of one test: passing until four runs ago, then failing with a new error that stays the same](docs/images/test-history.png)

The Insights tab puts the run next to the ones before it: the pass-rate trend, the most unstable tests, the ones
that got slower, the test habits to review and the slowest tests.

![The Insights tab: the pass-rate trend, the most unstable tests, tests that became slower, practices to review, the slowest tests and results by tag](docs/images/insights.png)

On GitHub, `lumyn comment` posts the summary on the pull request and keeps it up to date on every run.

![A pull request comment written by Lumyn: the release verdict, the counts and a table of failed tests with the likely cause of each](docs/images/pr-comment.png)

## How Lumyn compares

The table lists only what Lumyn already does, so it is not a full picture of the other tools. Each of them does
things Lumyn doesn't: Allure and ReportPortal have adapters for many more frameworks and languages, Cypress Cloud
runs tests in parallel across machines, and ReportPortal learns from the failures your team has already triaged.

|                                                                                           | Lumyn | Allure Report 3 | Mochawesome | Playwright HTML report | Cypress Cloud | ReportPortal |
| ----------------------------------------------------------------------------------------- | :---: | :-------------: | :---------: | :--------------------: | :-----------: | :----------: |
| Free, with no account and no server to run                                                |  ✅   |       ✅        |     ✅      |           ✅           |      🟡       |      🟡      |
| Opens from disk with a double click                                                       |  ✅   |       🟡        |     ✅      |           🟡           |      ❌       |      ❌      |
| One report for end-to-end and unit tests (Cypress, Playwright, WebdriverIO, Jest, Vitest) |  ✅   |       ✅        |     🟡      |           ❌           |      ❌       |      ✅      |
| History and trends between runs                                                           |  ✅   |       ✅        |     ❌      |           ❌           |      ✅       |      ✅      |
| A flaky score for each test                                                               |  ✅   |       🟡        |     ❌      |           🟡           |      🟡       |      ✅      |
| Failures with the same cause grouped together                                             |  ✅   |       ✅        |     ❌      |           ❌           |      🟡       |      ✅      |
| A likely cause and a suggested fix for each failure                                       |  ✅   |       ❌        |     ❌      |           ❌           |      🟡       |      🟡      |
| A replay of the page of a failed test, inside the report                                  |  ✅   |       ❌        |     ❌      |           🟡           |      ✅       |      ❌      |
| Steps, requests and console on one timeline                                               |  ✅   |       ❌        |     ❌      |           🟡           |      🟡       |      ❌      |
| A release verdict with quality gates you set                                              |  ✅   |       ✅        |     ❌      |           ❌           |      🟡       |      🟡      |
| A PDF summary and a spreadsheet of the tests, exported from the report                    |  ✅   |       🟡        |     ❌      |           ❌           |      🟡       |      ✅      |
| An accessibility target (WCAG 2.2 AA), checked by tests                                   |  ✅   |       🟡        |     ❌      |           ❌           |      ❌       |      ❌      |

✅ yes · 🟡 partly, with limits or on a paid plan (see the notes) · ❌ no

- Lumyn: the replay, the requests and the browser console come from Cypress, Playwright and WebdriverIO tests. Jest and Vitest
  tests have no page to record. The PDF goes through the print window of the browser ("Save as PDF"), and the CSV
  downloads directly. The contrast is measured by a browser test and the keyboard paths by others; no third
  party has audited the report (see [Accessibility](packages/lumyn/README.md#accessibility)).
- Allure Report (3.34): the report is a folder that `allure open` serves from a local web server, and a single HTML
  file is [an option](https://allurereport.org/docs/v3/configure/). Flaky tests get
  [a mark, not a number](https://allurereport.org/docs/test-stability/). Failures are grouped
  [by error message](https://allurereport.org/docs/categories/), and named causes need rules you write. Playwright
  traces open in Playwright's online Trace Viewer. [Quality gates](https://allurereport.org/docs/quality-gate/) are
  in Allure 3, not in Allure 2. The tests export [as CSV](https://allurereport.org/docs/export-csv/), with a plugin in
  the config or the `allure csv` command; we found no PDF export in its documentation or its code. It states no
  accessibility target, but its repository
  [runs WCAG 2.2 AA checks](https://github.com/allure-framework/allure3/pull/919) on its Allure 2-style interface (not
  on the default one), and the default interface documents
  [keyboard navigation](https://github.com/allure-framework/allure3/blob/main/packages/web-awesome/README.md).
- Mochawesome (8.1): a [reporter for Mocha](https://github.com/adamgruber/mochawesome), so it covers Mocha and
  Cypress tests. PDF export is [not planned](https://github.com/adamgruber/mochawesome/issues/176). The other
  features marked ❌ appear nowhere in its documentation; keyboard navigation is
  [an open request](https://github.com/adamgruber/mochawesome-report-generator/issues/56).
- Playwright HTML report (1.65): the list of tests opens from disk, but
  [traces need a local server](https://playwright.dev/docs/ci-intro#viewing-the-html-report)
  (`npx playwright show-report`). A test that passes on a retry is
  [marked as flaky](https://playwright.dev/docs/test-retries), with no score across runs. The replay of the page,
  the network and the console are in the [Trace Viewer](https://playwright.dev/docs/trace-viewer), which the report
  links to when tracing is on. Errors have a "Copy prompt" button for an AI assistant, like Lumyn's "Copy for AI".
  Neither PDF nor CSV is among the [built-in reporters](https://playwright.dev/docs/test-reporters). The
  documentation says nothing about the accessibility of the report.
- Cypress Cloud: a hosted service for Cypress tests. It needs an account and has
  [a free plan](https://www.cypress.io/pricing) with a monthly limit.
  [Flaky test analytics](https://docs.cypress.io/cloud/features/flaky-test-management) are on the paid plans. Errors
  are listed per run and in a report of the most common ones.
  [AI error summaries](https://docs.cypress.io/cloud/features/cypress-ai-features) explain a failure, with no
  suggested fix. [Test Replay](https://docs.cypress.io/cloud/features/test-replay) is on every plan, the free one
  included, works for runs on Chrome and Edge, not on Firefox or WebKit, and shows the commands, the network and the
  console of the same moment. There is no public accessibility statement for Cypress Cloud itself
  ([Cypress Accessibility](https://www.cypress.io/accessibility) is a product that checks your application).
  [Run Checks](https://docs.cypress.io/cloud/features/checks) set limits on failed and flaky tests, and failing the
  build on them takes a script of your own. The data of the charts downloads as CSV or Excel in
  [Enterprise Reporting](https://docs.cypress.io/cloud/features/analytics/enterprise-reporting), on the Enterprise
  plan, and that page mentions no PDF.
- ReportPortal (26.1): open source, but it is
  [a server you host](https://reportportal.io/docs/installation-and-deployment/installation-steps/) with Docker or
  Kubernetes and user accounts, or a paid service. The flaky rate is in
  [a dashboard widget](https://reportportal.io/docs/dashboards-and-visualization/FlakyTestCasesTableTop50/) that
  lists the 50 most unstable tests. [Auto-analysis](https://reportportal.io/docs/analysis/AutoAnalysisOfLaunches/)
  gives a failure the defect type of similar failures your team has triaged before, not a cause or a fix.
  [Quality gates](https://reportportal.io/docs/premium-features/) are a paid feature. A launch
  [exports as PDF, XLS or HTML](https://github.com/reportportal/docs/blob/develop/versioned_docs/version-26.1/working-with-test-results/OperationsUnderLaunches.mdx#export-launches-reports).
  It states no accessibility
  target; a 2026 change [made its greys meet contrast requirements](https://github.com/reportportal/service-ui/pull/5852).

Checked on December 10, 2026 against the official documentation of each tool (the accessibility row, the
export row and Test Replay on December 18, 2026). If something here is wrong or out of
date, please [open an issue](https://github.com/laerteneto/lumyn-reporter/issues).

## Frameworks

Lumyn works like Allure: a shared core plus a small adapter for each framework. End-to-end or unit tests, every
adapter produces the same report.

| Framework        | Package              | Docs                                                   |
| ---------------- | -------------------- | ------------------------------------------------------ |
| Cypress 16+      | `@lumyn/cypress`     | [packages/cypress](packages/cypress/README.md)         |
| Playwright 1.42+ | `@lumyn/playwright`  | [packages/playwright](packages/playwright/README.md)   |
| WebdriverIO 10+  | `@lumyn/webdriverio` | [packages/webdriverio](packages/webdriverio/README.md) |
| Jest 29+         | `@lumyn/jest`        | [packages/jest](packages/jest/README.md)               |
| Vitest 5+        | `@lumyn/vitest`      | [packages/vitest](packages/vitest/README.md)           |

Supported browsers are Chrome, Edge, Firefox and WebKit (Safari's engine); the WebdriverIO adapter is checked on
Chrome, Edge, Firefox and Safari. Your tests can be written in
JavaScript or TypeScript. Lumyn needs Node.js 22 or later. The core package, [`@lumyn/core`](packages/lumyn/README.md), contains the report generator
and the `lumyn` CLI.

## Repository layout

| Folder                                                                     | Published as                          | What it is                                                   |
| -------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------ |
| [`packages/lumyn`](packages/lumyn)                                         | `@lumyn/core`                         | Core: results format, report generator, report UI and CLI    |
| [`packages/cypress`](packages/cypress)                                     | `@lumyn/cypress`                      | Cypress 16+ adapter (plugin and support file)                |
| [`packages/playwright`](packages/playwright)                               | `@lumyn/playwright`                   | Playwright adapter (reporter)                                |
| [`packages/webdriverio`](packages/webdriverio)                             | `@lumyn/webdriverio`                  | WebdriverIO 10+ adapter (service, reporter and optional API) |
| [`packages/jest`](packages/jest)                                           | `@lumyn/jest`                         | Jest adapter (reporter and optional API)                     |
| [`packages/vitest`](packages/vitest)                                       | `@lumyn/vitest`                       | Vitest adapter (reporter and optional API)                   |
| [`packages/schema`](packages/schema)                                       | not published (part of `@lumyn/core`) | Types of the results format, shared by every adapter         |
| [`packages/report`](packages/report)                                       | not published (part of `@lumyn/core`) | React UI, built into one self-contained HTML file            |
| [`examples/shop-app`](examples/shop-app)                                   |                                       | Small web shop used by the browser demos                     |
| [`examples/cypress-demo`](examples/cypress-demo)                           |                                       | Cypress tests that pass, fail, are flaky or skipped          |
| [`examples/playwright-demo`](examples/playwright-demo)                     |                                       | The same scenarios in Playwright (Chromium, Firefox, WebKit) |
| [`examples/webdriverio-demo`](examples/webdriverio-demo)                   |                                       | The same scenarios in WebdriverIO (Chrome, Edge, Firefox)    |
| [`examples/webdriverio-jasmine-demo`](examples/webdriverio-jasmine-demo)   |                                       | WebdriverIO with the Jasmine framework                       |
| [`examples/webdriverio-cucumber-demo`](examples/webdriverio-cucumber-demo) |                                       | WebdriverIO with Cucumber: scenarios as tests                |
| [`examples/unit-shop`](examples/unit-shop)                                 |                                       | Cart logic (with bugs on purpose) for the unit-test demos    |
| [`examples/jest-demo`](examples/jest-demo)                                 |                                       | Jest demo with TypeScript and JavaScript tests               |
| [`examples/vitest-demo`](examples/vitest-demo)                             |                                       | Vitest demo with TypeScript and JavaScript tests             |

## Development

```bash
pnpm install
pnpm build              # report UI, then lumyn, then the adapters
pnpm test               # unit tests (Vitest) for the core, the report's helpers and the five adapters
pnpm test:ui            # opens a generated report from disk in Chromium, Firefox and WebKit (after pnpm build)
pnpm typecheck          # TypeScript in every package and demo, JavaScript demo files included
pnpm lint               # ESLint
pnpm format             # Prettier (CI runs format:check)
pnpm lint:md            # markdownlint
pnpm check              # typecheck, lint, format:check, lint:md and test
pnpm demo:cypress       # runs on Chrome, writes examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright    # writes examples/playwright-demo/lumyn-report/index.html
pnpm demo:webdriverio   # runs on Chrome, writes examples/webdriverio-demo/lumyn-report/index.html
pnpm demo:jest          # writes examples/jest-demo/lumyn-report/index.html
pnpm demo:vitest        # writes examples/vitest-demo/lumyn-report/index.html
pnpm demo:merged        # all demos in one report: examples/merged-report/index.html
pnpm verify:demos       # checks each demo report against its lumyn.expected.json
pnpm bench:report       # report for a synthetic suite of 5,000 tests: prints sizes and where to open it
pnpm bench:overhead     # run time of each demo with and without Lumyn (--extra 100 adds tests)
pnpm readme:images      # retakes the images in docs/images, except pr-comment.png (after pnpm build and demo:cypress)
                        # node scripts/readme-images.mjs --overview playwright  (or webdriverio, jest, vitest): the
                        # overview image of that adapter's README, after its demo ran
pnpm dev:report         # report UI with hot reload, using packages/report/dev/sample-report.json
```

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) first runs the checks above and validates the commit
messages. Then it runs the Cypress demo on Chrome, Edge, Firefox and WebKit, the Playwright demo on
Chromium, Firefox and WebKit, the WebdriverIO demo on Chrome, Firefox and Edge (and two small ones with Jasmine and Cucumber), and the Jest and Vitest demos (Jest also on its oldest supported version, 29). Each
report is verified, a generated report is opened from disk in the three browser engines, and a merged report of all
the demos is kept as a build artifact. When a push or pull request only changes documentation (Markdown files,
licenses, issue templates), the demos are skipped and only the checks and the commit messages run.

## Contributing

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), for example
  `feat(cypress): add cy.lumynStep` or `fix(report): keep filters on reload`. Suggested scopes: `lumyn`, `cypress`, `webdriverio`,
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
  `playwright`, `webdriverio`, `jest`, `vitest`, `lumyn`, `report`, `docs`, `ci`, `deps` and so on). Pull requests from forks are
  labelled by hand, because GitHub gives their workflows a read-only token.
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
2. Merging that pull request creates the tag and the GitHub release, then builds, tests and publishes the six
   packages to npm with npm's trusted publishing: npm checks that the package comes from this repository's release
   workflow, so there is no npm token to keep, and each version gets provenance. Nothing is published before the
   merge.

The release pull request is opened by GitHub Actions, so the CI checks don't run on it (GitHub's rule for pull
requests opened with the workflow token). They run on `main` after the merge, as for any other commit.

If the publish job fails after the release was created (the tag and the GitHub release exist, npm has nothing), fix
the cause on `main` and run the Release workflow by hand, in Actions › Release › Run workflow. It publishes the
version that is on `main` and skips the packages that are already on npm.

One-time setup: in the repository's Settings › Actions › General, allow GitHub Actions to create pull requests. On
npmjs.com, in the settings of each of the six packages, add a trusted publisher for GitHub Actions with the
repository `laerteneto/lumyn-reporter` and the workflow `release.yml`, and allow it to publish.
