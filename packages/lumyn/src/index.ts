/**
 * lumyn: core package.
 *
 * - The results format (types + SCHEMA_VERSION), shared by every adapter.
 * - {@link ResultsWriter}: writes results to disk in that format.
 * - {@link writeReport}: turns a results directory into the HTML report.
 *
 * Adapters: `@lumyn/cypress`, `@lumyn/playwright`, `@lumyn/webdriverio`, `@lumyn/jest`, `@lumyn/vitest`.
 */
export * from '@lumyn/schema';
export * from './analysis.js';
export * from './practices.js';
export * from './categories.js';
export * from './codeframe.js';
export * from './grouping.js';
export * from './history.js';
export * from './history-git.js';
export * from './ids.js';
export * from './quality.js';
export * from './quarantine.js';
export * from './stats.js';
export * from './summary.js';
export * from './comment.js';
export * from './replay.js';
export * from './recording.js';
export * from './report.js';
export * from './runtime.js';
export * from './writer.js';
