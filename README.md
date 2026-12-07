# Lumyn

Monorepo of **Lumyn**, the test report that explains why tests fail. Like Allure, it has one shared core and a
thin adapter per framework — every adapter produces the same report. See [PLAN.md](PLAN.md) for the product
vision and roadmap.

| Package | Published as | Description |
|---|---|---|
| [`packages/lumyn`](packages/lumyn) | `lumyn` | **Core**: results format, report generator, report UI and `lumyn` CLI |
| [`packages/cypress`](packages/cypress) | `cypress-lumyn-reporter` | Cypress 16+ adapter (plugin + support file) |
| [`packages/playwright`](packages/playwright) | `playwright-lumyn-reporter` | Playwright adapter (reporter) |
| [`packages/schema`](packages/schema) | — (private, bundled into `lumyn`) | Versioned, framework-agnostic results types |
| [`packages/report`](packages/report) | — (private, bundled into `lumyn`) | React UI, built into one self-contained HTML file |
| [`examples/shop-app`](examples/shop-app) | — | Demo app shared by both demos |
| [`examples/cypress-demo`](examples/cypress-demo) | — | Passing, failing, flaky and skipped Cypress tests |
| [`examples/playwright-demo`](examples/playwright-demo) | — | Same scenarios in Playwright (Chromium, Firefox, WebKit) |

## Development

```bash
pnpm install
pnpm build              # report UI → lumyn → adapters
pnpm demo:cypress       # → examples/cypress-demo/lumyn-report/index.html
pnpm demo:playwright    # → examples/playwright-demo/lumyn-report/index.html
pnpm dev:report         # report UI with hot reload (packages/report/dev/sample-report.json)
pnpm typecheck
```
