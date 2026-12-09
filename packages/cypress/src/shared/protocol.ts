import type { LumynConsoleEntry, LumynError, LumynRequest, LumynStep, LumynTestMeta } from '@lumyn/core';

/** Key used to expose the collector port from the Node side to the browser side. */
export const PORT_KEY = 'lumynPort';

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
}

export type CollectorMessage = TestEndMessage;
