# Pitfalls: Playwright

Read this before changing the Playwright adapter (`packages/playwright`): requests, step titles, devices and annotations. The replay is in [replay.md](replay.md). Add new pitfalls of this area here.

- **Playwright requests** come from the same optional fixture as the console (`context.on('request' | 'response' |
'requestfinished' | 'requestfailed')`), sent to the reporter as the `lumyn-network` attachment. `fetch`/XHR are
  always kept; other resource types only when they fail, and cancelled loads (`ERR_ABORTED`) are ignored.
- Playwright 1.65: the step title is short (`Click`); the target (locator/URL) comes in `step.subtitle`. Devices
  (`devices[...]`) use `defaultBrowserType`, not `browserName`.
- **Playwright annotations.** The annotations of a test and the ones of its results overlap: newer versions of
  Playwright repeat in each result what was declared with the test, so the reporter counts each one once
  (`uniqueAnnotations`). Without it every parameter showed up twice.
