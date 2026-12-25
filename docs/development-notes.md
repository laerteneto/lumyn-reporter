# Development notes

Details that used to live in `CLAUDE.md`: how each part of Lumyn is built, the interface decisions, the tests and
demos, and the rules for the README images. `CLAUDE.md` keeps the rules that apply to every task and points here.
Read the section that matches the area before changing it, and keep it up to date when the code changes. The
technical pitfalls are in [pitfalls/](pitfalls/), one file per area, and the history of past decisions is in
[history.md](history.md).

## Interface details

Refined in Dec 2026 with the Impeccable skill (critique 26/40, then 30/40).

- Layout: a large test detail panel (it takes almost the whole screen on narrow screens); the summary shrinks when
  a test is open. Simple first, depth on request (Dec 2026 review, with Cypress Cloud as the reference the user
  likes): the test detail starts with the error and the likely cause, and the table of the test's last runs is
  closed (`test-timeline-toggle`); the filter menus of the test list sit behind a "Filters" button and open by
  themselves when the overview sets a filter; the right panel has three tabs instead of a sidebar (`OverviewTab` in
  `Overview.tsx`, kept in `App.tsx` and in the link as `#/insights` and `#/run`): Overview (verdict, comparison,
  failures, failure reasons, flaky), Insights (trend, most unstable, slower, practices, slowest, tags, features)
  and Run (specs, environment); a click on a past run of the trend picks it as the compared run and goes back to
  the Overview tab, and the link to its CI build is next to the "Compared with" menu. No settings section: there is
  nothing to configure in a static report. A merged report lists specs by framework, then file, then browser
  (`loadResults`).
- The top of the report (`Summary.tsx`) leads with the traffic light and the health score ("How is it calculated?"
  opens the explanation in place); the run's numbers follow, and the status counts partition the tests: passed
  means passed without a retry, so passed, flaky, failed and skipped add up to the total (the `passed` filter
  follows). The overview keeps the reasons as "Release checks". No donut and no stat cards.
- A failure in quarantine looks the same everywhere: grey, with the quarantine mark, listed last, and left out of
  the Overview tab number, the red counts of the test list and the Run tab; the comparison says "(1 in
  quarantine)". A failure reason lists failed tests only, like its count.
- Text colours: the `text-muted` and `text-subtle` tokens of `styles.css` (AA in both themes), never slate-400/500
  for text. Violet is for links, focus, selection and the main action only. One focus ring for every control.
- The test detail: status, severity and owner under the title, then the error (Cypress's wrapper around an
  application error folded, `errorHeadline`), the likely cause, the history, the replay (it opens and plays from
  the failing step) and the timeline; "About this test" (tags, epic, description, links) after them. The stack
  trace marks the project's first frame (`stackFrames`); a test skipped because a hook failed says which test
  (`skippedByHook`).
- Below `lg` the test list folds into a "Tests (n)" bar: a filter set from the overview or the counts unfolds it
  and scrolls to it, and opening a test folds it and moves the focus to the title. The page never scrolls past
  the panels on wide screens (cards are `relative` so screen-reader-only text stays inside them).
- Keyboard: one tab stop for the whole test list (arrows and `j`/`k` move, the focus follows the selection), a
  "Skip to the details" link first, the overview tabs follow the WAI-ARIA tabs pattern, and focus moves to an
  opened test's title and back to the tab on close.
- "Export" in the header (`ExportMenu.tsx`, Dec 2026, item 14 of [PLAN.md](../PLAN.md)): "Summary in PDF" calls `window.print()`
  and "All tests in CSV" downloads a file (`export.ts`). The user chose the browser's print window over a PDF
  library in every report (simpler and lighter; the cost is one more click). `PrintSummary.tsx`, next to `App` in
  `main.tsx`, is what any print of the page gives: always light, 10 tests per list, only the likely cause (the
  suggested fix points at things that are not on paper). The CSV follows the language, uses `;` in Portuguese and
  neutralizes cells that would run as formulas. Its columns are listed in the `@lumyn/core` README.
- The header shows when the tests ran; the generation date only when the report was generated later.
- Accessibility is a documented selling point (the "Accessibility" section of the `@lumyn/core` README, WCAG 2.2
  AA). Keep what it says true: the contrast is guarded by a browser test (`lowContrastText` in
  `packages/lumyn/e2e/helpers.ts`), and the keyboard paths by the tests of `interactions.spec.ts`.

## How each feature is built

- **Done in Phase 3:** local history (`history.ts` in the core: `analyzeHistory`, `flakyScore`, `updateHistory`;
  the `history` option in all 4 adapters; CLI `--history`), failure groups (`grouping.ts`: signature = category +
  normalized message + `file:line`), the per-test timeline (`TestTimeline.tsx`; history results carry `e`, a short
  error, and `k`, an error key without the failing line), the link from each run to its CI build, and the `git`
  storage (`history-git.ts`, CLI `--history-storage git`), and the "Compared with" menu (the change of each test
  comes from `testChange` in `@lumyn/schema`, shared by the core and the UI; `removedSince` holds the removed tests
  per older run), and the Executive View with quality gates (`quality.ts`: `healthScore`, `evaluateQuality`,
  stored as `report.quality`; the verdict and the score at the top of the report (`Summary.tsx`), the reasons in
  `ExecutiveSummary.tsx`; the `gates` option in all 4 adapters, CLI flags and `lumyn gate`, which exits with 1 on
  red). The health score formula is documented in the `@lumyn/core` README and must stay in sync with
  `SEVERITY_WEIGHTS`.
- **Phase 4, in this order:** "Copy for AI" + `failures.md` (done: `failures.ts` in `@lumyn/schema`, shared by
  the core, which writes the file, and the UI buttons), the pre-analysis by rules (done: `analysis.ts` in the core,
  `analyzeFailures` fills `test.analysis` with rule ids and evidence and runs again after the history is added;
  English texts in `hintText` in `@lumyn/schema`, Portuguese in `i18n.tsx`; `FailureAnalysis.tsx` in the test
  detail), the bad practice detector (done: `practices.ts` in the core, `checkPractices` fills `test.practices` for
  Cypress and Playwright specs, using the framework of each spec's run; texts in `practiceText` in `@lumyn/schema`
  and in `i18n.tsx`; `TestPractices.tsx` in the test detail and the overview), the unified timeline (done:
  `buildTimeline` in `packages/report/src/timeline.ts` merges the steps, the requests, the console and the
  screenshots of an attempt by time, and `AttemptTimeline.tsx` replaced the separate steps and console sections;
  `attempt.requests` holds method, URL, status and times, never headers or bodies), the Cypress replay (done:
  `attempt.replay` points to a gzipped script file written by `ResultsWriter.writeReplay`; `ReplayPlayer.tsx`
  plays it with rrweb's replayer and stays in sync with the timeline; links to a step and to a moment of the
  replay), and the Playwright replay (done: the optional fixture records the page, `recording.ts` in the adapter
  holds what the fixture and the reporter share, and the file format, the writer and the player are the ones of
  Cypress). Every Phase 4 item is done. Phase 5 (team features) is done too, in the order recorded in
  [history.md](history.md#phase-5-cut-down-to-launch-sooner). The PR comment on GitHub is done: `lumyn comment` (CLI only), `summary.ts` in the core
  (`summarizeRun` gives the data, `summaryMarkdown` the text),
  `comment.ts` (GitHub REST calls with `fetch`, the event file for the PR number, the job summary). One comment per
  key, found by the hidden `commentMarker` line and updated on each run; posting only warns, never fails the build;
  `@name` and `#12` in titles get a zero-width space so nobody is notified. The `merged-report` job in `ci.yml`
  runs it, so every pull request of this repository checks it against the real API. Notifications (Slack, Teams,
  Discord) left Phase 5 and have no date (Dec 2026: they can't be tested for real now); when they come back they
  reuse `summarizeRun`. Failure triage left Phase 5 too and has no date (too much interface and file format
  design for a static report): the quarantine entries carry the kind of problem (product, test, environment) and
  the issue link instead. Quarantine (the last item of Phase 5) is done: `lumyn.quarantine.json` in the project
  root lists tests by spec file and full title; `quarantine.ts` in the core reads it (`loadQuarantine`, never
  throws, a bad entry is skipped with a warning) and marks the tests (`applyQuarantine`, called in `buildReport`
  before the stats and the quality); `inQuarantine` in `@lumyn/schema` is the one check used by the score, the
  gates, the stats, the summary and the UI. A quarantined test counts for nothing in the health score and the
  traffic light whatever its result, but stays "failed" in the numbers (`stats.quarantined`). After `until` the
  quarantine is `expired` and the test counts again. An entry is "unmatched" only when its spec file ran. The
  4 adapters take `quarantine` (a path or `false`) and the CLI `--quarantine` (repeatable) / `--no-quarantine`.
  UI: `QuarantinePanel.tsx`, a list filter and lines in `ExecutiveSummary.tsx`. Each demo has a quarantine file
  and `lumyn.expected.json` marks the test with `"quarantine": true`. The rule
  tables in the `@lumyn/core` README ("Likely cause and suggested fix", "Test practices to review")
  must stay in sync with the rules. The demo verifier fails on practices in a test that `lumyn.expected.json` does
  not list, so a new rule that flags a demo test needs its entry there.

## Tests, demos and CI

- Tests: `pnpm test` (Vitest, 327 tests, including `packages/report/test` for the report's pure helpers) and
  `pnpm test:ui` (Playwright, `packages/lumyn/e2e`: opens a generated report from disk in Chromium, Firefox and
  WebKit; needs `pnpm build` first). `report.spec.ts` checks what each feature shows; `interactions.spec.ts` checks
  the controls (status tabs and the counts at the top, filter menus, search, keyboard shortcuts, theme and language,
  the parts of a test, a merged report, a narrow screen, a run with no failures). See
  [pitfalls/report.md](pitfalls/report.md) before writing one that presses a key.
- Demos checked by `scripts/verify-report.mjs` against `examples/*/lumyn.expected.json`: Cypress on Chrome, Edge,
  Firefox and WebKit; Playwright on Chromium, Firefox and WebKit; WebdriverIO on Chrome, Firefox, Edge and Safari
  (`LUMYN_DEMO_BROWSER`; Safari against `lumyn.expected.safari.json`, the second argument of the script), plus
  `webdriverio-jasmine-demo` and `webdriverio-cucumber-demo` on Chrome; Jest; Vitest.
- CI (`.github/workflows/ci.yml`): quality gates, Conventional Commits, browser matrix, unit test demos (Jest also
  on its oldest supported version, 29), the report opened from disk in three browser engines, and a merged report
  of all frameworks as an artifact. A `changes` job skips the demo jobs when only docs changed (`*.md`, licenses,
  issue templates, the `marketing/` folder); the quality gates and the commit check always run. The `git` history
  push is checked on GitHub Actions by the `merged-report` job (it writes to `lumyn-history`), which also posts
  the pull request comment.
- Benchmarks: for Playwright, `pnpm bench:overhead` turns the recording off on the "without" side, since the demo
  tests import the fixture either way. The measurements so far are in
  [history.md](history.md#collection-overhead-measurements).
- Quality gates: ESLint (flat config, typescript-eslint, react-hooks), Prettier, markdownlint-cli2, `tsc` on
  packages, tests and demos, Husky + lint-staged + commitlint. CI runs all of them before the demos.
- The demos mix JavaScript and TypeScript on purpose: Cypress has the support file and `login.cy.ts` in TS and the
  rest in JS; Playwright has `login.spec.js` in JS (checked with `checkJs`) and the rest in TS.
- `marketing/` holds the user's promotional images (LinkedIn cover and the like). Nothing in the project uses it,
  it is not in any package, and the README images stay in `docs/images`.

Commands:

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

## README images and comparison table

- Seven images in `docs/images`, retaken with `pnpm readme:images` (the Cypress demo on Chrome with a made-up
  history; `pr-comment.png` is a screenshot of a real comment on GitHub, taken by hand). The root README uses
  relative paths; the package READMEs use `raw.githubusercontent.com` URLs, because npm does not serve files from
  outside the package. Each adapter README opens with the overview of a run of its own framework (Dec 2026
  decision: someone on the WebdriverIO page sees a WebdriverIO run): `overview.png` is Cypress, and
  `overview-<framework>.png` comes from `node scripts/readme-images.mjs --overview <framework>` after that demo ran
  (playwright, webdriverio, jest, vitest). Retake the images when the interface changes.
- The comparison table in the README is very simple: Lumyn's main advantages over competitors (Allure,
  Mochawesome, the Playwright HTML report, Cypress Cloud, ReportPortal…). List only what is already done, and check
  each competitor feature against official sources before publishing.

## Impeccable setup

`.claude/skills/impeccable` and `.claude/agents/impeccable-*.md` come from `npx impeccable install` (refresh them
with `npx impeccable update`), so the linters and Prettier ignore them; don't edit them by hand. Its hooks are in
`.claude/settings.json`, shared with the team. After `npx impeccable update`, check `.claude/settings.local.json`:
the installer writes its hooks there, and if it adds them again they run twice. Remove those entries (the whole file
if nothing else is in it), then run `pnpm check`. The product context it works from is `packages/report/PRODUCT.md`
(users, purpose, brand commitments, WCAG 2.2 AA); its critique and audit snapshots go to
`packages/report/.impeccable/`, which git, Prettier and markdownlint ignore.
