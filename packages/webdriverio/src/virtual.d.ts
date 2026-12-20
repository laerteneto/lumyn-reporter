/**
 * The source code of rrweb's recorder (a self-contained script), as a string. It is provided at build time by the
 * plugin in `tsup.config.ts`: the recorder has to run inside the page of the application, which is another window.
 */
declare module 'virtual:rrweb-record' {
  const source: string;
  export default source;
}
