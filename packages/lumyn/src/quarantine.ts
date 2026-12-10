import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LumynQuarantineEntry, LumynQuarantineKind, LumynReport, LumynSpecResult } from '@lumyn/schema';
import { toPosix } from './ids.js';

/** The quarantine file read when no path is given, in the folder the tests run from. */
export const QUARANTINE_FILE = 'lumyn.quarantine.json';

const KINDS: LumynQuarantineKind[] = ['product', 'test', 'environment'];

/**
 * Reads the quarantine file. `path` is the file to read (default: `lumyn.quarantine.json` in the current folder,
 * where a missing file simply means no quarantine). Never throws: a file that cannot be used is a warning, and an
 * entry with a mistake is skipped, so a typo never hides the whole report.
 */
export function loadQuarantine(path?: string): LumynQuarantineEntry[] | undefined {
  const file = resolve(path ?? QUARANTINE_FILE);
  if (!existsSync(file)) {
    if (path) console.warn(`[lumyn] Quarantine file not found: ${file}`);
    return undefined;
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.warn(`[lumyn] Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
  const list = Array.isArray(data) ? data : (data as { tests?: unknown } | null)?.tests;
  if (!Array.isArray(list)) {
    console.warn(`[lumyn] ${file} must hold a "tests" list: no test is in quarantine.`);
    return undefined;
  }
  const entries: LumynQuarantineEntry[] = [];
  list.forEach((item: unknown, index) => {
    const skip = (why: string) => console.warn(`[lumyn] ${file}: entry ${index + 1} skipped, ${why}.`);
    if (typeof item !== 'object' || item === null) return skip('it is not an object');
    const { file: spec, test, reason, kind, issue, until } = item as Record<string, unknown>;
    if (typeof spec !== 'string' || !spec.trim()) return skip('it has no "file"');
    if (typeof test !== 'string' || !test.trim()) return skip('it has no "test"');
    if (kind !== undefined && kind !== '' && !KINDS.includes(kind as LumynQuarantineKind)) {
      return skip(`"kind" must be ${KINDS.join(', ')}`);
    }
    if (until !== undefined && until !== '' && (typeof until !== 'string' || endOfDay(until) === undefined)) {
      return skip('"until" must be a date like 2027-01-31');
    }
    entries.push({
      file: spec.trim(),
      test: test.trim(),
      ...(typeof reason === 'string' && reason.trim() ? { reason: reason.trim() } : {}),
      ...(kind ? { kind: kind as LumynQuarantineKind } : {}),
      ...(typeof issue === 'string' && issue.trim() ? { issue: issue.trim() } : {}),
      ...(until ? { until: until as string } : {}),
    });
  });
  return entries;
}

/**
 * Adapters: turns the `quarantine` option into what `writeReport` needs. A path is resolved from the project root,
 * and with no option the default file of that folder is used when it exists.
 */
export function resolveQuarantineOption(option: string | false | undefined, root: string): string | false {
  if (option === false) return false;
  if (option) return resolve(root, option);
  const file = resolve(root, QUARANTINE_FILE);
  return existsSync(file) ? file : false;
}

/** The last millisecond of a `YYYY-MM-DD` day in UTC, or undefined when the text is not such a date. */
function endOfDay(date: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const time = Date.parse(`${date}T23:59:59.999Z`);
  return Number.isNaN(time) ? undefined : time;
}

/** Spec paths written by hand: `./a\b.cy.js` and `a/b.cy.js` are the same file. */
const normalizePath = (path: string) => toPosix(path).replace(/^\.\//, '');
const normalizeTitle = (title: string) => title.replace(/\s+/g, ' ').trim();

/**
 * Marks the tests that are in the quarantine list (`test.quarantine`) and returns what goes in `report.quarantine`.
 * An entry applies to its test in every browser or project. A quarantine whose `until` day is over is marked as
 * expired, and the test counts again. An entry is "unmatched" only when its spec file ran without that test: a run
 * of part of the suite says nothing about the files it left out. Call it before the stats and the quality.
 */
export function applyQuarantine(
  specs: Array<Pick<LumynSpecResult, 'relativePath' | 'tests'>>,
  entries: LumynQuarantineEntry[],
  now = Date.now(),
): NonNullable<LumynReport['quarantine']> {
  const byKey = new Map<string, { entry: LumynQuarantineEntry; matched: boolean }>();
  const key = (file: string, title: string) => `${normalizePath(file)}\u0000${normalizeTitle(title)}`;
  for (const entry of entries) byKey.set(key(entry.file, entry.test), { entry, matched: false });

  const filesThatRan = new Set<string>();
  for (const spec of specs) {
    filesThatRan.add(normalizePath(spec.relativePath));
    for (const test of spec.tests) {
      const found = byKey.get(key(spec.relativePath, test.fullTitle));
      if (!found) continue;
      found.matched = true;
      const { reason, kind, issue, until } = found.entry;
      const end = until ? endOfDay(until) : undefined;
      test.quarantine = {
        ...(reason ? { reason } : {}),
        ...(kind ? { kind } : {}),
        ...(issue ? { issue } : {}),
        ...(until ? { until } : {}),
        ...(end !== undefined && now > end ? { expired: true as const } : {}),
      };
    }
  }

  return {
    unmatched: [...byKey.values()]
      .filter(({ entry, matched }) => !matched && filesThatRan.has(normalizePath(entry.file)))
      .map(({ entry }) => ({ file: entry.file, test: entry.test })),
  };
}
