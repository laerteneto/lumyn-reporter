import type { LumynConsoleEntry, LumynError, LumynRequest, LumynStep, LumynTestMeta } from '@lumyn/core';

/** Key used to expose the collector port from the Node side to the browser side. */
export const PORT_KEY = 'lumynPort';
/**
 * Key used to expose the collector token: a random value made for each run, part of the address the browser side
 * sends to. The collector listens on the machine's own address, which any page open in a browser of that machine
 * can reach, so it only accepts what comes with the token.
 */
export const TOKEN_KEY = 'lumynToken';
/** Key used to expose the `replay` option: `on-failure`, `always` or `off`. */
export const REPLAY_KEY = 'lumynReplay';

/** When the recording of the page is kept. */
export type ReplayMode = 'on-failure' | 'always' | 'off';

/** An rrweb event: only the fields Lumyn reads. */
export interface RecordedEvent {
  type: number;
  timestamp: number;
  data?: unknown;
}

export interface TestEndMessage {
  type: 'test:end';
  spec: string;
  titlePath: string[];
  title: string;
  attempt: number;
  state: string;
  startedAt: number;
  durationMs: number;
  error?: LumynError;
  steps: LumynStep[];
  console: LumynConsoleEntry[];
  /** `fetch` and XHR calls of the application, from the Command Log. */
  requests?: LumynRequest[];
  body?: string;
  location?: { file: string; line?: number; column?: number };
  /** Set with `cy.lumyn({...})`. */
  meta?: LumynTestMeta;
  /** Added with `cy.lumynAttach(...)`. */
  attachments?: Array<{ name: string; contentType: string; content: string }>;
  /** Recording of the page (rrweb events), sent only for the attempts whose recording is kept. */
  replay?: { events: RecordedEvent[]; truncated?: boolean };
}

/**
 * The answer to a request that was still open when its attempt was sent: Cypress reports it late, sometimes during
 * the next test. It replaces the request at `index` in that attempt.
 */
export interface RequestUpdateMessage {
  type: 'request:update';
  spec: string;
  titlePath: string[];
  attempt: number;
  index: number;
  request: LumynRequest;
}

export type CollectorMessage = TestEndMessage | RequestUpdateMessage;
