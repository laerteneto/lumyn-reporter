// The source of rrweb's recorder as text, put here at build time (see `tsup.config.ts`). The service loads this
// module only when it records the page, so a run with `replay: false` never reads it.
export { default } from 'virtual:rrweb-record';
