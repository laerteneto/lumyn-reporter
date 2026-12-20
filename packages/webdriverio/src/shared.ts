/**
 * In a WebdriverIO worker the tests, the service and the reporter share one process. The runtime API
 * (`@lumyn/webdriverio/api`) sends its events through `process.emit` under this name, so it works even when the
 * test code loads another copy of this package than the one WebdriverIO loaded.
 */
export const RUNTIME_EVENT = 'lumyn:webdriverio';
