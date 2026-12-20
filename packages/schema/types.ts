// The `types` entry of this package, read by tsup when it inlines these types into @lumyn/core's type file (see
// packages/lumyn/tsup.config.ts). It is a file of its own on purpose: tsup reaches the entry through the
// node_modules link and every other file by its real path, so with `src/index.ts` as the entry each type would
// be declared twice.
export * from './src/index';
