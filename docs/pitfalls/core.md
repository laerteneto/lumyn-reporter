# Pitfalls: the core

Read this before changing failure categories, merged reports or the reading of results in `@lumyn/core`. Add new pitfalls of this area here.

- Failure categories (`categorizeFailure` in the core): Playwright assertion errors always include "waiting for
  locator" in the call log, so that alone doesn't mean the element is missing.
- When merging different frameworks, specs with the same path stay separate and get the framework as `project`.
  The same goes for one framework in several browsers (Cypress on Chrome and Firefox): the spec id has no browser,
  so `loadResults` keeps them apart by the run's browser and uses it as `project`. Machines that split one run in
  the same browser are still merged.
- Results and history with a `schemaVersion` newer than the core's are skipped with a warning, and a newer history
  file is never rewritten.
