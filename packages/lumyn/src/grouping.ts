import type { LumynError, LumynFailureGroup, LumynReport } from '@lumyn/schema';
import { stripAnsi } from './codeframe.js';
import { stableId } from './ids.js';

const MAX_LINES = 4;

/**
 * The part of an error that identifies its cause: the first meaningful lines of the message (not the call log or the
 * stack), with numbers and ids normalized so "expected 5.5" and "expected 7.1" look alike.
 */
export function normalizeErrorMessage(message: string): string {
  const lines: string[] = [];
  for (const raw of stripAnsi(message).split('\n')) {
    const line = raw.trim();
    if (/^(Call log:|at\s)/.test(line)) break;
    if (!line || line.startsWith('- ') || line.startsWith('+ ')) continue; // diff lines repeat Expected/Received
    lines.push(line);
    if (lines.length === MAX_LINES) break;
  }
  return lines
    .join(' | ')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\d+(\.\d+)?/g, 'N')
    .slice(0, 300);
}

/** Same cause = same kind of failure, same message template and same failing line of code. */
export function failureSignature(error: LumynError, category?: string): string {
  const where = error.codeFrame ? `${error.codeFrame.file}:${error.codeFrame.line}` : '';
  return [category ?? '', error.name, normalizeErrorMessage(error.message), where].join('\u0000');
}

/** Failed tests that share a cause (only groups of two or more tests), biggest first. */
export function groupFailures(specs: LumynReport['specs']): LumynFailureGroup[] {
  const groups = new Map<string, LumynFailureGroup>();
  for (const spec of specs) {
    for (const test of spec.tests) {
      if (test.status !== 'failed') continue;
      const attempt = [...test.attempts].reverse().find((a) => a.error);
      if (!attempt?.error) continue;
      const signature = failureSignature(attempt.error, attempt.category);
      const id = stableId(signature);
      let group = groups.get(id);
      if (!group) {
        const frame = attempt.error.codeFrame;
        group = {
          id,
          category: attempt.category,
          name: attempt.error.name,
          // First two meaningful lines: e.g. "expect(locator).toHaveText(expected) failed · Locator: locator('#total')".
          message: stripAnsi(attempt.error.message)
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 2)
            .join(' · ')
            .slice(0, 300),
          location: frame ? `${frame.file}:${frame.line}` : undefined,
          tests: [],
        };
        groups.set(id, group);
      }
      group.tests.push(test.id);
    }
  }
  return [...groups.values()].filter((g) => g.tests.length > 1).sort((a, b) => b.tests.length - a.tests.length);
}
