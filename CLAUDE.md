# Lumyn: context for Claude

Lumyn is a test report that aims to beat Allure: readable by non-technical people, with the depth developers need
for debugging. Launched in Dec 2026; there is no planned phase, and what comes next is picked by what users ask
for. The user's general preferences live in their `~/.claude/CLAUDE.md`; this file holds only what is specific to
Lumyn and applies to every task. Repository: <https://github.com/laerteneto/lumyn-reporter> (folder
`lumyn-reporter`); usage and development are in `README.md`.

## What to read, and when

| When                                    | Read                                                    |
| --------------------------------------- | ------------------------------------------------------- |
| Changing code in a known area           | `docs/pitfalls/<area>.md` (areas below)                 |
| Changing `packages/report` (the UI)     | `docs/development-notes.md` › Interface details         |
| Changing a built feature (see below)    | `docs/development-notes.md` › How each feature is built |
| Changing tests, demos, CI or benchmarks | `docs/development-notes.md` › Tests, demos and CI       |
| Changing README images or the table     | `docs/development-notes.md` › README images             |
| Running `npx impeccable update`         | `docs/development-notes.md` › Impeccable setup          |
| Delivering or changing one feature      | The section of `PLAN.md` that names it                  |
| Planning, architecture or several areas | `PLAN.md`, whole                                        |
| Asking why something was decided        | `docs/history.md`                                       |
| Install, build or local server trouble  | `docs/pitfalls/environment.md`                          |

Pitfall areas: cypress, playwright, replay (rrweb), webdriverio, jest, vitest, adapter-apis, core (failure
categories, merged reports, `schemaVersion`), history-storage, report, build-and-release, environment. Built
features: history, failure groups, quality gates, "Copy for AI", the analysis and practice rules, the timeline, the
replays, the PR comment, quarantine.

For a change in one area, read the matching files above in full and only the section of `PLAN.md` that names the
feature. For planning, architecture or a change across several areas, read `PLAN.md` whole. When in doubt, read
more. Its 23 features are numbered across sections, and each ends with its status (done, a phase, or no date).

## Rules for every task

- Before handing over any change, run `pnpm check` (types, ESLint, Prettier, Markdown, tests).
- **A user-facing feature is only done when it is documented**: the README of the affected package and, for CI
  setup, the CI guide in `@lumyn/core`. Example: history documents the local default, the `history.storage` option,
  the GitHub Actions cache example and the CI warning, which links to that documentation.
- The user decides names and scope. Ask before changing package names or the roadmap, and before starting a no-date
  item of `PLAN.md`.
- When something is picked or delivered, update its status in `PLAN.md` and the Future roadmap, and give every new
  no-date item a description there. Record finished phases and decisions in `docs/history.md`, and new pitfalls in
  the matching `docs/pitfalls/<area>.md`.
- commitlint checks commit messages (the `commit-msg` hook and CI). Scopes: lumyn, cypress, playwright,
  webdriverio, report, schema, demo, ci, deps, release.
- A squash merge writes its commit on GitHub, past the hook, and CI lints it on `main`. Keep every line of its body
  at 100 characters or less, and pass the pull request title, since a single-commit pull request otherwise takes
  the commit's message: `gh pr merge <n> --squash --delete-branch --subject "<title>" --body ""`.
- For UI and design work (the report app in `packages/report`, or a new page), use the `impeccable` skill, even when
  building something new; another design skill only when the user names it. Its product context is
  `packages/report/PRODUCT.md`.
- Retake the README images (`pnpm readme:images`) when the interface changes.
- Inline `python3 -c` / `node -e` are blocked by a local hook: use a heredoc (`python3 - <<'EOF'`).

## Fixed decisions

- **Architecture**: a shared core plus a thin adapter per framework, in a monorepo. `@lumyn/core`
  (`packages/lumyn`: types, `ResultsWriter`, `writeReport`, the HTML interface, the `lumyn` CLI) and the adapters
  `@lumyn/cypress`, `@lumyn/playwright`, `@lumyn/webdriverio`, `@lumyn/jest`, `@lumyn/vitest`, each in
  `packages/<framework>`. `@lumyn/schema` and `@lumyn/report` are private and bundled into `@lumyn/core`. Every
  published package is under the npm scope `@lumyn`; folders keep their names and the CLI is `lumyn`. The adapter
  generates the report by itself at the end of the run.
- **Adapters stay in the Node ecosystem.** Each must work in JavaScript and TypeScript projects (compiled JS plus
  `.d.ts`); the demos mix both on purpose.
- **No Electron** anywhere (code, demos, CI, tests, docs): Cypress is dropping it. Every Cypress command of the
  project names a browser (`pnpm demo:cypress` and `pnpm bench:overhead` run on Chrome).
- **Supported versions**: Node 22+, Cypress 16+ (nothing older), Playwright 1.42+, WebdriverIO 10+, Jest 29+,
  Vitest 5+. Change the `engines` and `peerDependencies` only together with what CI runs.
- **Browsers**: Chrome, Edge, Firefox and WebKit (Safari) in Cypress and Playwright; WebdriverIO on Chrome, Edge,
  Firefox and Safari.
- **CI: GitHub Actions only.** Add no code, tests or README examples for other providers; their untested examples
  live in `docs/other-ci-providers.md`.
- **Interface**: a single self-contained HTML file (opens via `file://`), EN first and PT, light and dark theme, no
  settings section.
- **Releases**: release-please, one version for all packages and one CHANGELOG at the root. Merging the release PR
  publishes to npm through trusted publishing, so it counts as a release. Publish no empty placeholder packages.
- **Decided against**: Lumyn Server, an MCP server, calling an AI provider, and publishing the last N full reports
  in a branch. Ask before bringing one back.

## Commands

```bash
pnpm install && pnpm build   # build first, or the `lumyn` bin is not linked into the examples
pnpm check                   # types + ESLint + Prettier + Markdown + tests
pnpm test:ui                 # the report opened from disk in three browser engines (after pnpm build)
```

The demo, benchmark and image commands are in `docs/development-notes.md` › Tests, demos and CI.
