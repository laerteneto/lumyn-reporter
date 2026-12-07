// Retry failing tests twice so the report can tell real failures from flaky tests.
// `logErrorsBeforeRetry` also keeps the error of each failed attempt for the report.
jest.retryTimes(2, { logErrorsBeforeRetry: true });
