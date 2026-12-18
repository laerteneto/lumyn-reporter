# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: QA engineers and developers** who open the report after a test run, most often a failed CI run, to
  find out why tests failed and what to fix. They need the error, the likely cause, the steps, network, console,
  screenshots, replay and history of each failing test.
- **Secondary: managers, PMs and other non-technical people** who read the top of the report to decide whether a
  release can go out (the verdict, the health score, what changed since the last run). They should understand it
  without knowing the test framework.

## Product Purpose

Lumyn is a test report for Cypress, Playwright, Jest and Vitest that tells you **why** your tests failed. The
adapter writes the report at the end of the run: one self-contained HTML file opened with a double click, no
server. Success means a reader finds the cause of a failure without leaving the report, and a non-technical reader
gets a release answer at a glance.

## Positioning

"The reporter that understands each framework from the inside and that anyone on the team can read." Compared with
Allure, Mochawesome, the Playwright HTML report and Cypress Cloud: failure replay inside a static file (free, unlike
Cypress Cloud's Test Replay), a likely cause and suggested fix from fixed rules (no AI, no cost, nothing sent
anywhere), failures grouped by error signature, history and run comparison inside the current report, and a release
verdict with quality gates.

## Operating Context

- Opened from disk (`file://`) or from a CI artifact or GitHub Pages, in Chrome, Edge, Firefox or Safari, on desktop
  and sometimes on a narrow screen.
- Reached from a CI build (GitHub Actions), a pull request comment written by `lumyn comment`, or a local test run.
- Used next to the code editor and the CI log; failures can be copied into the reader's own AI assistant ("Copy for
  AI", `failures.md`).
- Cypress Cloud is the reference the owner likes for "simple first, depth on request".

## Capabilities and Constraints

- One self-contained HTML file; data is embedded once through the `__LUMYN_DATA__` placeholder. Replay data loads
  through `<script>` files next to the report because `fetch` is blocked on `file://`. No backend, no settings to
  configure.
- English (first) and Portuguese; light and dark theme; keyboard shortcuts.
- Layout decisions already made: the summary shrinks when a test is open; a large test detail panel (almost full
  screen on narrow screens) that starts with the error and the likely cause; the table of the test's last runs starts
  closed; the test list filters sit behind a "Filters" button and open by themselves when the overview sets a
  filter; the right panel has three tabs: Overview (verdict, comparison, failures, failure reasons, flaky), Insights
  (trend, most unstable, slower, practices, slowest, tags, features) and Run (specs, environment). A merged report
  lists specs by framework, then file, then browser.
- Scale: must stay usable with suites of thousands of tests (`pnpm bench:report` uses 5,000).
- Terminology: run, spec, test, attempt, retry, flaky, quarantine, failure group, likely cause, health score,
  quality gates, traffic light (ready, release with care, not ready), "Compared with".
- Browser tests (`pnpm test:ui`) and README screenshots (`pnpm readme:images`) depend on the current interface and
  must be updated with any visual change.

## Brand Commitments

- Name: **Lumyn**. Tagline idea: "it lights up why the test failed". Both stay.
- The current logo (`Logo` in `src/components/Header.tsx`, also on `marketing/lumyn-linkedin-cover.png`) stays.
- Voice: plain words a non-technical reader understands, no hype; texts say what happened and what to do next.
- No mention or use of Electron anywhere.

## Evidence on Hand

- Demo reports generated from `examples/` (Cypress, Playwright, Jest, Vitest and a merged report).
- README screenshots in `docs/images` and a LinkedIn cover in `marketing/`.
- No testimonials, user counts, logos of adopters or benchmarks against competitors beyond the checked comparison
  table in the README. Do not invent any.

## Product Principles

1. Simple first, depth on request: the answer (what failed, why) comes before the details.
2. The report is self-sufficient: no server, no account, no cost, works offline from a file.
3. Honest signals: a likely cause is labeled as coming from rules, not presented as a diagnosis.
4. Fit the framework the user already has instead of flattening every framework into the same shape.

## Accessibility & Inclusion

WCAG 2.2 AA in both light and dark themes: contrast, full keyboard use (the shortcuts included) and screen reader
labels.
