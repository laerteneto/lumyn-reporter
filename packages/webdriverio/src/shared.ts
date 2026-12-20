/**
 * In a WebdriverIO worker the tests, the service and the reporter share one process. The runtime API
 * (`@lumyn/webdriverio/api`) sends its events through `process.emit` under this name, so it works even when the
 * test code loads another copy of this package than the one WebdriverIO loaded.
 */
export const RUNTIME_EVENT = 'lumyn:webdriverio';

/** Function of the page the recorder calls with each event. Not `__lumynReplay`: the report itself uses that name. */
export const REPLAY_BINDING = '__lumynRecord';
/** Function of the page that records the whole page again, called when a test starts on a page left open. */
export const REPLAY_SNAPSHOT = '__lumynSnapshot';
