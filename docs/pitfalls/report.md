# Pitfalls: the report

Read this before changing the report template, the report app (`packages/report`) or its browser tests. Add new pitfalls of this area here.

- **Report template**: the `__LUMYN_DATA__` placeholder must appear exactly once in the HTML; the UI code must not
  contain that string (it detects data with `startsWith('{')`).
- **Keyboard shortcuts and browser tests.** In `pnpm test:ui`, wait for the report to be on screen before pressing a
  key. The shortcuts are registered in a layout effect of `App.tsx`, so they exist as soon as the report is on the
  page: with a plain effect a key pressed right after the first paint was lost (a WebKit test in CI lost one).
