/**
 * lumyn: core package.
 *
 * - The results format (types + SCHEMA_VERSION), shared by every adapter.
 * - {@link ResultsWriter}: writes results to disk in that format.
 * - {@link writeReport}: turns a results directory into the HTML report.
 *
 * Adapters: `cypress-lumyn-reporter`, `playwright-lumyn-reporter`, `jest-lumyn-reporter`, `vitest-lumyn-reporter`.
 */
export * from '@lumyn/schema';
export * from './categories.js';
export * from './codeframe.js';
export * from './grouping.js';
export * from './history.js';
export * from './history-git.js';
export * from './ids.js';
export * from './quality.js';
export * from './stats.js';
export * from './report.js';
export * from './runtime.js';
export * from './writer.js';
