# Lumyn: context for Claude

Lumyn is a test report that aims to beat Allure: an interface that non-technical people can read, with the depth
developers need for debugging (steps, errors with code, screenshots, videos, traces, history, flaky tests). Full
vision, differentiators and roadmap: [PLAN.md](PLAN.md). Usage and development: [README.md](README.md).

## How to work on this project

The user's general preferences (language, Git, Conventional Commits, pull requests, npm publishing, writing) live
in their `~/.claude/CLAUDE.md`. This file only holds what is specific to Lumyn.

- commitlint checks commit messages (the `commit-msg` hook and CI). Suggested scopes: lumyn, cypress, playwright,
  webdriverio, report, schema, demo, ci, deps, release.
- A squash merge writes its commit on GitHub, past the `commit-msg` hook, and CI lints it once it lands on `main`
  (the "Conventional Commits" job). Keep its title as the pull request title and every line of its body at 100
  characters or less, or merge with an empty body (`gh pr merge <n> --squash --delete-branch --body ""`).
- Before handing over any change, run `pnpm check` (types, ESLint, Prettier, Markdown, tests).
- **A user-facing feature is only done when it is documented** (the README of the affected package and, for CI
  setup, the CI guide in `@lumyn/core`). Example: history documents the local default, the `history.storage` option, the
  GitHub Actions cache example and the CI warning, which links to that documentation.
- The user decides names and scope. Ask before changing package names or the roadmap.
- For UI and design work (the report app in `packages/report`, or a new page), use the `impeccable` skill, even when
  building something new. Use another design skill only when the user names it. `.claude/skills/impeccable` and
  `.claude/agents/impeccable-*.md` come from `npx impeccable install` (refresh them with `npx impeccable update`), so
  the linters and Prettier ignore them; don't edit them by hand. Its hooks are in `.claude/settings.json`, shared
  with the team. After `npx impeccable update`, check `.claude/settings.local.json`: the installer writes its hooks
  there, and if it adds them again they run twice. Remove those entries (the whole file if nothing else is in it),
  then run `pnpm check`. The product context it works from is `packages/report/PRODUCT.md` (users, purpose, brand
  commitments, WCAG 2.2 AA); its critique and audit snapshots go to `packages/report/.impeccable/`, which git,
  Prettier and markdownlint ignore.

## Decisions already made

- **Same architecture as Allure, in a monorepo**: a shared core plus a thin adapter per framework.
  - `@lumyn/core` (packages/lumyn): the published core with the types, `ResultsWriter`, `writeReport`, the HTML interface
    and the `lumyn` CLI.
  - `@lumyn/cypress` (packages/cypress), `@lumyn/playwright` (packages/playwright),
    `@lumyn/webdriverio` (packages/webdriverio), `@lumyn/jest` (packages/jest) and `@lumyn/vitest`
    (packages/vitest): the adapters.
  - `@lumyn/schema` and `@lumyn/report` are private and get bundled into `@lumyn/core` at build time.
  - Every published package lives in the npm org `lumyn` (Dec 2026 decision): npm refused the name `lumyn` (too
    similar to `luxon`), and the user wanted all names under one scope. Folders keep their names (`packages/lumyn`
    for `@lumyn/core`) and the CLI command is still `lumyn`. New adapters follow the same pattern
    (`@lumyn/webdriverio`). The first `0.1.0` also went out under the old unscoped names
    (`cypress-lumyn-reporter` and the other three) before the switch.
  - Unlike Allure, the adapter generates the report by itself at the end of the run.
- **No Electron (Dec 2026 decision, Phase 7.1 in PLAN.md, done)**: Cypress is going to drop it, so the user wants no
  use or mention of Electron anywhere in the project (code, demos, CI, tests, docs). Don't add new ones. A plain
  `cypress run` picks it as the default browser, so every Cypress command of the project names a browser
  (`pnpm demo:cypress` and `pnpm bench:overhead` run on Chrome, which has to be installed).
- **Cypress: version 16+ only.** No compatibility with older versions.
- **Browsers to cover**: Chrome, Edge, Firefox and WebKit (Safari), in both Cypress and Playwright. WebdriverIO
  is covered on Chrome, Edge and Firefox, and on Safari (a macOS runner in CI), where the console, the requests,
  the replay and the video come from a script in the page, since Safari has no WebDriver BiDi.
- **Unit tests (Phase 2)**: adapters for Jest and Vitest, right after Phase 1. Confirmed names:
  `@lumyn/jest` and `@lumyn/vitest`.
- **Images in the README**: the user wants screenshots/GIFs of the interface in the README. They were left for the
  last phase (Phase 7), since earlier images would go out of date. Done: seven images in `docs/images`, retaken
  with `pnpm readme:images` (the Cypress demo on Chrome with a made-up history; `pr-comment.png` is a screenshot of
  a real comment on GitHub, taken by hand). The root README uses relative paths; the package READMEs use
  `raw.githubusercontent.com` URLs, because npm does not serve files from outside the package. Each adapter README
  opens with the overview of a run of its own framework (Dec 2026 decision: someone on the WebdriverIO page sees
  a WebdriverIO run): `overview.png` is Cypress, and `overview-<framework>.png` comes from
  `node scripts/readme-images.mjs --overview <framework>` after that demo ran (playwright, webdriverio, jest,
  vitest). Retake the images when the interface changes.
- **Comparison table in the README**: the user wants a very simple table with Lumyn's main advantages over
  competitors (Allure, Mochawesome, the Playwright HTML report, Cypress Cloud, ReportPortal…). Do it together with
  the images (Phase 7): list only what is already done, and check each competitor feature against official sources
  before publishing.
- **GitHub bots** (see PLAN.md › Repository automation): done before Phase 3. Dependabot (`.github/dependabot.yml`,
  groups, `chore(deps): …` commits, no auto-merge) instead of Renovate; CodeQL (`.github/workflows/codeql.yml`), a
  labeler per package and issue/PR templates. The Playwright Docker image tag in `ci.yml` is bumped by hand together
  with `@playwright/test`. On GitHub: Dependabot alerts and security updates, and "Private vulnerability
  reporting". release-please (`.github/workflows/release.yml`): one version for the six packages and one
  CHANGELOG at the root, because `packages/report` and `packages/schema` ship inside `@lumyn/core` and release-please
  assigns commits by folder. First release `0.1.0`, quiet (no announcement). Merging the release PR publishes to
  npm, so it counts as a release. npm access is trusted publishing (the `release.yml` workflow is linked to each
  package on npmjs.com). The npm org `lumyn` protects the `@lumyn/*` names (created by the
  user); don't publish empty placeholder packages. `0.1.0` was published by the user from their machine (trusted
  publishing can only be set up on a package that exists, so it has no provenance); from `0.2.0` on, CI publishes
  the packages with provenance and the trusted publishers are validated. `@lumyn/webdriverio` came later the same
  way: `0.14.0` by hand (Dec 2026), then from CI.
- **JS and TS**: every adapter must work in JavaScript and TypeScript projects (publish compiled JS plus `.d.ts`).
  The demos mix both on purpose: Cypress has the support file and `login.cy.ts` in TS and the rest in JS; Playwright
  has `login.spec.js` in JS (checked with `checkJs`) and the rest in TS.
- **Quality gates**: ESLint (flat config, typescript-eslint, react-hooks), Prettier, markdownlint-cli2, `tsc` on
  packages, tests and demos, Husky + lint-staged + commitlint. CI runs all of them before the demos.
- **Interface**: a single self-contained HTML file (opens via `file://`); EN (first) and PT; light and dark theme; a
  large test detail panel (it takes almost the whole screen on narrow screens); the summary shrinks when a test is
  open. Simple first, depth on request (Dec 2026 review, with Cypress Cloud as the reference the user likes): the
  test detail starts with the error and the likely cause, and the table of the test's last runs is closed
  (`test-timeline-toggle`); the filter menus of the test list sit behind a "Filters" button and open by themselves
  when the overview sets a filter; the right panel has three tabs instead of a sidebar (`OverviewTab` in
  `Overview.tsx`, kept in `App.tsx` and in the link as `#/insights` and `#/run`): Overview (verdict, comparison,
  failures, failure reasons, flaky), Insights (trend, most unstable, slower, practices, slowest, tags, features) and
  Run (specs, environment); a click on a past run of the trend picks it as the compared run and goes back to the
  Overview tab, and the link to its CI build is next to the "Compared with" menu. No settings section: there is
  nothing to configure in a static report. A merged report lists specs by framework, then file, then browser
  (`loadResults`).
  The details of each part (top of the report, quarantine, colours, test detail, narrow screens, keyboard,
  export, accessibility) are in [docs/development-notes.md](docs/development-notes.md) › Interface details:
  read it before any change to `packages/report`.
- **CI: GitHub Actions only** (Dec 2026 decision, to keep the project simple). `detectCi` reads branch, commit and
  build link from GitHub Actions only; any other CI is a generic `{ provider: 'CI' }` from the `CI` variable, which
  is enough for the history warning and for the `git` storage to push. `lumyn comment` only posts on GitHub. Don't
  add code, tests or README examples for other providers: their untested examples live in
  `docs/other-ci-providers.md` (marked as not tested), and real support for them is a no-date wish under "Other CI
  providers" in PLAN.md.
- Repository: folder `lumyn-reporter`, GitHub <https://github.com/laerteneto/lumyn-reporter> (the folder and repo
  name don't change the npm package names).

## Current state

- **Launched in Dec 2026 with 0.11.1.** Phases 0 to 5, 7 (README images and comparison table) and 7.1 (no
  Electron) are done; Phase 6 has the WebdriverIO adapter (released in Dec 2026 with 0.14.0) and no date for the
  other adapters. There is no planned phase after the launch: what is
  wanted is described, item by item, under "Future roadmap (no date)" in PLAN.md, and the order comes from what
  users ask for. PLAN.md is the source of truth: each of the 23 features there ends with its status (done, a phase,
  or no date). Keep those statuses and the Future roadmap up to date when something is picked or delivered, and
  give every new no-date item a description there.
  - **How Phases 3 to 5 are built** (history, failure groups, quality gates, "Copy for AI", the analysis and
    practice rules, the timeline, the replays, the PR comment, quarantine): the files, functions and rules
    that must stay in sync are in [docs/development-notes.md](docs/development-notes.md) › How each feature
    is built. Read it before changing one of them.
  - **Before the announcement (done):** the `git` history push is checked on GitHub Actions by the `merged-report` job of
    this repository's CI (it writes to `lumyn-history`). Releases are automated with release-please. The collection overhead was measured (Dec 2026, see
    PLAN.md › Risks) and is under 5%, the replays included (WebdriverIO: about 10 ms per test, almost all of it
    the recording for the replay). For Playwright, `pnpm bench:overhead` turns the
    recording off on the "without" side, since the demo tests import the fixture either way. The browser tests of
    the report's controls and the last read of the READMEs are done (Dec 2026), and the announcement followed.
  - **What the user wants from history:** the comparison happens inside the report of the current run, with no need
    to open older reports. Publishing the last N full reports in a branch was considered and left out (more options
    for the user, heavier repository, more code); ask before bringing it back.
  - **History storage (PLAN.md, item 10):** `local` (default) + `git` + recipes for custom storage. Decisions for
    `git`: a `lumyn-history` branch in the project's own repo, one small file per run in a folder per code branch,
    only CI writes (local runs read), a new code branch starts from the main branch's history, 100 runs per branch
    and 90 days without a run before cleanup (both configurable), a failure never breaks the test run, and the CLI
    gets the same option. The report embeds the 30 most recent runs of each test. Publishing the report on Pages is
    a docs recipe, not an option in the code (no `branch: 'gh-pages'`).
  - **After the launch (no date, Dec 2026 decisions):** more adapters (Phase 6), other CI providers,
    notifications, failure triage and the other no-date features, each described under "Future roadmap (no date)"
    in PLAN.md. Let what users ask for decide the order, and ask the user before starting one.
  - **Decided against:** Lumyn Server (the user wants simple infrastructure), an MCP server, and calling an AI
    provider from Lumyn.
  - **WebdriverIO adapter (Dec 2026, released with 0.14.0):** `@lumyn/webdriverio`, WebdriverIO 10+ with
    Mocha, picked by the user after the launch. A Selenium/Java/JUnit adapter was considered first and set
    aside: the user wants one ecosystem (Node) to maintain, so don't propose adapters outside it. It covers
    what the Cypress and Playwright adapters cover (steps, metadata API, screenshots, console, requests,
    replay, practices, categories, likely causes). Its first version, `0.14.0`, was published by the user by hand
    (trusted publishing needs the package to exist); from the next one on it is in the pack list of
    `release.yml` and CI publishes it with the others. It runs with Mocha, Jasmine and
    Cucumber (a scenario is a test). Safari runs without WebDriver BiDi: the console, the requests, the
    replay and the video come from a script the service adds to the page and reads after each command
    (`classic.ts`; the demo has `lumyn.expected.safari.json` for it, since `browser.mock` does not exist there). Not covered: Appium, multiremote. The video comes from Firefox's own
    screencast, and on Chrome and Edge from pictures of the page that ffmpeg (on the `PATH`) joins. How it is built and its pitfalls are in
    [docs/development-notes.md](docs/development-notes.md) › Technical pitfalls.
  - Adapters: Cypress, Playwright, WebdriverIO, Jest and Vitest. Tests: `pnpm test` (Vitest, 327 tests, including `packages/report/test` for the report's pure helpers) and `pnpm test:ui`
    (Playwright, `packages/lumyn/e2e`: opens a generated report from disk in Chromium, Firefox and WebKit; needs
    `pnpm build` first). `report.spec.ts` checks what each feature shows; `interactions.spec.ts` checks the controls
    (status tabs and the counts at the top, filter menus, search, keyboard shortcuts, theme and language, the parts of a test, a
    merged report, a narrow screen, a run with no failures). Wait for the report to be on screen before pressing a
    key. The shortcuts are registered in a layout effect of `App.tsx`, so they exist as soon as the report is on
    the page: with a plain effect a key pressed right after the first paint was lost (a WebKit test in CI lost one).
  - Demos checked by `scripts/verify-report.mjs` against `examples/*/lumyn.expected.json`: Cypress on Chrome, Edge,
    Firefox and WebKit; Playwright on Chromium, Firefox and WebKit; WebdriverIO on Chrome, Firefox, Edge and Safari
    (`LUMYN_DEMO_BROWSER`; Safari against `lumyn.expected.safari.json`, the second argument of the script), plus `webdriverio-jasmine-demo` and `webdriverio-cucumber-demo` on Chrome; Jest; Vitest.
  - CI (`.github/workflows/ci.yml`): quality gates, Conventional Commits, browser matrix, unit test demos (Jest also
    on its oldest supported version, 29), the report opened from disk in three browser engines, and a merged report
    of all frameworks as an artifact. A `changes` job skips the demo jobs when only docs changed (`*.md`, licenses,
    issue templates, the `marketing/` folder); the quality gates and the commit check always run.
  - `marketing/` holds the user's promotional images (LinkedIn cover and the like). Nothing in the project uses it,
    it is not in any package, and the README images stay in `docs/images`.
  - Supported versions: Node 22+, Cypress 16+, Playwright 1.42+, WebdriverIO 10+, Jest 29+, Vitest 5+. Change the `engines` and
    `peerDependencies` only together with what CI runs.

## Technical pitfalls found so far

Read [docs/development-notes.md](docs/development-notes.md) › Technical pitfalls before touching these areas:
the Cypress collector channel and request logs, Playwright requests, the replay in both adapters (rrweb),
screenshots, hooks and step names, WebKit, the public adapter APIs, failure categories, WebdriverIO, Jest, Vitest, merged
reports, history with partial runs, the `git` history storage, `schemaVersion` and the report template. Add
new pitfalls there.

## This machine's environment

- pnpm 11: builds are allowed through `allowBuilds` in `pnpm-workspace.yaml`.
- Workspace package bins (`lumyn`) are only linked if `dist` exists at install time: run `pnpm build` first and, if
  the bin is missing, delete the example's `node_modules` and run `pnpm install` again.
- Hooks from a local plugin block inline `python3 -c` / `node -e`: use a heredoc (`python3 - <<'EOF'`).
- `playwright-webkit` has `allowBuilds: false` (its install script would download WebKit). So do `edgedriver`
  and `geckodriver`, pulled in by WebdriverIO, which fetches the driver it needs when a run starts.
- WebdriverIO 10.2 declares Node 24.22.1+ and this machine has 24.19.0: it runs, with an engine warning on
  install.
- **CI and WebKit**: the Playwright jobs and the Cypress · WebKit job run in the
  `mcr.microsoft.com/playwright:vX-noble` image (browsers and libraries already installed). Installing with `apt` on
  the runner once took 20 minutes on slow mirrors. When updating Playwright, change these together:
  `@playwright/test`, `playwright-webkit` and the image tag in `ci.yml`.
- Vitest resolves workspace packages from source (the `source` condition in `@lumyn/core`'s `exports`).
- Old Playwright versions (tried 1.42 and 1.50) hang on this machine's Node 24 before running any test, so the
  oldest supported Playwright can't be checked locally by swapping the version in the demo.
- `.claude/launch.json` has servers for the demo reports (4173 Cypress, 4174 Playwright, 4175 merged, 4176 Jest,
  4177 Vitest, 4178 WebdriverIO) and the UI in dev mode (5173). The Python server caches files: after
  regenerating, reload the page without cache. The preview pane opens a `file://` report without the files next
  to it, so screenshots and the replay only show through one of these servers.

## Commands

```bash
pnpm install && pnpm build
pnpm check               # types + ESLint + Prettier + Markdown + tests
pnpm test:ui             # opens a generated report from disk in three browser engines (after pnpm build)
pnpm bench:report        # report for a synthetic suite of 5,000 tests (sizes, and a file to open)
pnpm bench:overhead      # run time of each demo with and without Lumyn (--extra N adds passing tests)
pnpm readme:images       # retakes docs/images from the Cypress demo (after pnpm build and pnpm demo:cypress)
pnpm demo:cypress        # examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright     # examples/playwright-demo/lumyn-report/index.html
pnpm demo:webdriverio    # examples/webdriverio-demo/lumyn-report/index.html (Chrome; LUMYN_DEMO_BROWSER=firefox|edge|safari)
pnpm demo:merged         # examples/merged-report/index.html
pnpm verify:demos
```
