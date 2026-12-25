# Pitfalls: the development environment

Read this when installing, building, running a demo or a local server fails, or before updating Playwright or the
CI images. Add new pitfalls of this area here. The one rule that affects every task (inline `python3 -c` / `node -e`
are blocked) is in `CLAUDE.md`.

- pnpm 11: builds are allowed through `allowBuilds` in `pnpm-workspace.yaml`.
- Workspace package bins (`lumyn`) are only linked if `dist` exists at install time: run `pnpm build` first and, if
  the bin is missing, delete the example's `node_modules` and run `pnpm install` again.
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
