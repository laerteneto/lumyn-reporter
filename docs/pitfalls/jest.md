# Pitfalls: Jest

Read this before changing the Jest adapter (`packages/jest`). Add new pitfalls of this area here.

- **Jest**: tests run in workers; the API (`@lumyn/jest/api`) writes JSONL events to a temporary folder (the
  `LUMYN_JEST_RUNTIME_DIR` variable, set in the reporter's constructor) and registers a `beforeEach` that marks the
  start of each attempt. `retryReasons` only exists with `jest.retryTimes(n, { logErrorsBeforeRetry: true })`;
  flaky = passed after more than one run (`invocations`). With TypeScript 6, `ts-jest` needs an explicit `rootDir`.
