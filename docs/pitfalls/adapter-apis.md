# Pitfalls: public adapter APIs

Read this before changing the public API of any adapter (metadata, steps, attachments). Add new pitfalls of this area here.

- Public adapter APIs: Cypress uses `cy.lumyn({...})` (severity, owner, description, issue, tms, links, parameters,
  epic, feature, story), `cy.lumynAttach(...)`, `cy.lumynStep(title, fn)` and `composeOn(on)`; Playwright uses
  `annotation` (same fields; `parameter` as `name=value`), `testInfo.attach`, `test.step` and the
  `@lumyn/playwright/fixture` fixture (the reporter reads its `lumyn-console` attachment). Both accept the
  `environment` option (free-form values shown in the Environment section). WebdriverIO, Jest and Vitest:
  `lumyn.meta / step / attach` imported from `@lumyn/webdriverio/api`, `@lumyn/jest/api` or `@lumyn/vitest/api`
  (Vitest also accepts `annotate`). The WebdriverIO service also takes `screenshotOnFailure` and `replay`.
- API steps record start and end as separate events (`step:start` / `step:end`) to keep the real order.
