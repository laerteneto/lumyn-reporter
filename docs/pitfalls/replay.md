# Pitfalls: the replay (rrweb)

Read this before changing the replay of the Cypress and Playwright adapters, or the player in the report. The WebdriverIO replay is in [webdriverio.md](webdriverio.md). Add new pitfalls of this area here.

- **Replay (rrweb 2)**. The recorder has to run inside the page of the application, which is another window than
  the support file's: its UMD build is embedded in the support bundle as a string (the `virtual:rrweb-record`
  import, resolved by an esbuild plugin in `packages/cypress/tsup.config.ts` and typed in `src/virtual.d.ts`),
  evaluated in the page on `window:before:load`, and its global is deleted at once. A page left open by the
  previous test is dropped, unless `testIsolation` is `false`: then the attempt asks for a fresh full snapshot.
  The plugin writes each recording on arrival (`Collector` keeps only the reference) as
  `window.__lumynReplay(id, "<base64 gzip>")`, loaded by a `<script>` tag because `fetch` is blocked on `file://`.
  The player is rrweb's replayer UMD plus its styles, built into `dist/replay-player.js` by
  `packages/lumyn/scripts/copy-template.mjs` and copied next to a report only when it has a recording: the two
  parts appended to it need a `;` between them. rrweb's npm packages don't ship the license text, so
  `third-party-licenses/rrweb.txt` holds it and both builds put it in a header comment. The esbuild plugin and the
  header live in `scripts/rrweb-recorder.mjs`, shared by the Cypress and Playwright tsup configs. Paused at a
  moment, rrweb's replayer shows what happened before it, not at it: `ReplayPlayer` pauses one millisecond later.
  rrweb stamps events with the clock of the page, and `cy.clock()` before `cy.visit()` replaces it (every event at
  0, or at the fake date): `pushReplayEvent` stamps each event with the support window's `Date.now()` instead,
  which `cy.clock()` leaves alone. With a clock, rrweb's mouse moves wait on the page's `setTimeout` until a
  `cy.tick()`, so a test that never ticks records none (clicks and typing are still there).
- **Playwright replay** (`packages/playwright/src/recording.ts`). The fixture adds the recorder with
  `context.addInitScript` (evaluated against a private object, so the page gets no global) and receives each event
  through `context.exposeBinding('__lumynRecord')`. Events are stamped with the worker's clock on arrival, not the
  page's (a test may replace the clock, a browser may run on another machine). The reporter's `replay` option
  reaches the workers through the `LUMYN_PLAYWRIGHT_REPLAY` variable, set in the reporter's constructor. A new tab
  starts as an empty page that is already loaded (`readyState` is not `loading`, the body is empty): the recorder
  is not even evaluated there, and a `MutationObserver` starts it if content is written in (`page.setContent`, a
  script of the test). Don't tell that page by its address: Firefox reports an empty one. `page.setContent` on a
  page being recorded rewrites the document and removes the recorder's listeners (a `MutationObserver` on the
  document survives): the script starts the recorder again when a new root element shows up after a snapshot. One
  page at a time: another tab is recorded only after the first closes. On WebKit rrweb leaves a hidden `rr-block`
  frame in its snapshots, which is harmless.
