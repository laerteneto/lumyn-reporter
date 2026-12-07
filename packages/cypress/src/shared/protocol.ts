import type { LumynConsoleEntry, LumynError, LumynStep } from 'lumyn';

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
  body?: string;
  location?: { file: string; line?: number; column?: number };
}

export type CollectorMessage = TestEndMessage;
