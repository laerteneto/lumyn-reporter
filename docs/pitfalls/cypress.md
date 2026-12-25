# Pitfalls: Cypress

Read this before changing the Cypress adapter (`packages/cypress`): the collector channel, the request logs, screenshots, hook names, `cy.lumynStep` and WebKit. The replay is in [replay.md](replay.md). Add new pitfalls of this area here.

- **Cypress 16 closed the internal `cy.task` channel** (`run:privileged`). The support file sends data to Node
  through a **synchronous** XHR to a local HTTP server started by the plugin; the port reaches the browser through
  `config.expose` / `Cypress.expose()` (not `Cypress.env`). Any page open in a browser of the machine can reach that
  port, so the address carries a random token made for each run (`TOKEN_KEY`, exposed like the port), and
  `parseMessage` keeps only the fields of the protocol: a message must never set what the plugin works out (the
  status of a test, the path of a file).
- **Cypress logs every `xhr`/`fetch` request in the Command Log**, so there is only one message per attempt (in
  `test:after:run`) and the support file filters out the collector's own URL. Those logs (`name: 'request'`) become
  `attempt.requests`, not steps. Cypress sends their `log:changed` late, sometimes during the next test: the support
  file keeps the live log from `log:added` and reads `log.toJSON()` at the end of the attempt for the status, and a
  `log:changed` for an unknown id never starts a request. The log's `updatedAtTimestamp` moves when the test ends,
  so the duration comes from when the first answered `log:changed` arrived. A request still open at the end of the
  attempt is sent without a status and kept in `openRequests`: if its answer is reported before the next test
  starts, a `request:update` message completes it in the collector. After that Cypress closes the log (state
  `passed`, no status) and drops the answer, so "no answer" is final. This race showed up in CI on WebKit only: a
  demo test that checks a request must wait for it (`cy.wait('@alias')`).
- Cypress screenshots are attached to the next `test:end` message (the failure screenshot is taken before the
  attempt ends).
- Hook name for each step: `Cypress.state('runnable')` with `type === 'hook'` at the time of `log:added`.
- **Cypress on WebKit**: Cypress produces no code frame and no source-mapped stack for errors (its own limitation);
  the verifier accepts this through `noCodeFrameBrowsers`.
- `cy.lumynStep` uses Command Log grouping (`Cypress.log({ groupStart: true })` + `endGroup()`); each command's level
  comes from `groupLevel` in `log:added` and becomes the step's `depth`.
