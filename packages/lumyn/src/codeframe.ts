import { readFileSync } from 'node:fs';
import { extname, relative } from 'node:path';
import type { LumynCodeFrame } from '@lumyn/schema';
import { toPosix } from './ids.js';

const sourceCache = new Map<string, string[] | undefined>();

function readLines(file: string): string[] | undefined {
  if (!sourceCache.has(file)) {
    try {
      sourceCache.set(file, readFileSync(file, 'utf8').split(/\r?\n/));
    } catch {
      sourceCache.set(file, undefined);
    }
  }
  return sourceCache.get(file);
}

/**
 * Builds a code frame (the failing line with a few lines around it) by reading the source file — for
 * frameworks that only report a file/line/column, like Jest and Vitest. Same format as Cypress and Playwright:
 *
 *     10 |   cy.contains('Pen').click();
 *   > 11 |   expect(total).toBe(25.4);
 *        |                 ^
 */
export function codeFrameFromSource(
  file: string,
  line: number,
  column: number,
  options: { rootDir?: string; context?: number } = {},
): LumynCodeFrame | undefined {
  const lines = readLines(file);
  if (!lines || line < 1 || line > lines.length) return undefined;
  const context = options.context ?? 2;
  const first = Math.max(1, line - context);
  const last = Math.min(lines.length, line + context);
  const width = String(last).length;
  const frame: string[] = [];
  for (let n = first; n <= last; n++) {
    const gutter = `${n === line ? '>' : ' '} ${String(n).padStart(width)} |`;
    frame.push(`${gutter}${lines[n - 1] ? ` ${lines[n - 1]}` : ''}`);
    if (n === line && column > 0) frame.push(`  ${' '.repeat(width)} | ${' '.repeat(column - 1)}^`);
  }
  return {
    frame: frame.join('\n'),
    file: options.rootDir ? toPosix(relative(options.rootDir, file)) : toPosix(file),
    line,
    column,
    language: extname(file).slice(1) || undefined,
  };
}

/** Reads `path:line:column` from a stack frame such as `at fn (/a/b.ts:4:17)` or `at /a/b.ts:4:17` (no regex). */
function parseStackFrame(frame: string): { path: string; line: number; column: number } | undefined {
  let text = frame.trim();
  if (text.endsWith(')') && text.includes('(')) text = text.slice(text.lastIndexOf('(') + 1, -1);
  else if (text.startsWith('at ')) text = text.slice(3).trim();
  const lastColon = text.lastIndexOf(':');
  const previousColon = text.lastIndexOf(':', lastColon - 1);
  if (previousColon <= 0) return undefined;
  const line = Number(text.slice(previousColon + 1, lastColon));
  const column = Number(text.slice(lastColon + 1));
  if (!Number.isInteger(line) || !Number.isInteger(column)) return undefined;
  const path = text.slice(0, previousColon);
  return { path: path.startsWith('file://') ? path.slice('file://'.length) : path, line, column };
}

/** Finds the first `file:line:column` of a stack trace that points to `file` (e.g. the test file). */
export function locationInStack(stack: string | undefined, file: string): { line: number; column: number } | undefined {
  if (!stack) return undefined;
  const target = toPosix(file);
  for (const raw of stack.split('\n')) {
    const frame = parseStackFrame(raw);
    if (!frame) continue;
    const path = toPosix(frame.path);
    if (path === target || path.endsWith(`/${target}`) || target.endsWith(path)) {
      return { line: frame.line, column: frame.column };
    }
  }
  return undefined;
}

const ANSI = new RegExp(String.raw`\u001b\[[0-9;]*m`, 'g');

/** Removes terminal colors from framework messages. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}
