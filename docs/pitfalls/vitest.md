# Pitfalls: Vitest

Read this before changing the Vitest adapter (`packages/vitest`). Add new pitfalls of this area here.

- **Vitest 5**: the reporter uses `onTestRunEnd` + `TestCase.attempts()/logs()/meta()/annotations()`; the API writes
  to `task.meta.lumyn` through `TestRunner.getCurrentTest()`. The reporter turns on `includeTaskLocation`. Console
  timestamps are whole milliseconds, so attempts in the same millisecond put the console on the last one.
