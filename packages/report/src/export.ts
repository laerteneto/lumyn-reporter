import { inQuarantine, type LumynReport } from '@lumyn/schema';
import type { Dict, Locale } from './i18n';
import { cutText, errorSummary, failureCategory } from './utils';

/** A spreadsheet cell holds 32,767 characters at most; the full error is in the report. */
const MAX_ERROR = 1_000;

/** Name of the exported files, without the extension: `lumyn-shop-2026-12-18` (the day the tests ran). */
export function exportName(report: Pick<LumynReport, 'title' | 'startedAt'>): string {
  const slug = report.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const day = new Date(report.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${slug || 'lumyn'}-${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

type Cell = string | number | undefined;

function csvCell(value: Cell): string {
  let text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  // Test titles and errors can hold anything, and a spreadsheet runs a cell that starts with one of these as a formula.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The run as a table for a spreadsheet: one row per test, and one for each spec file that could not run. Excel reads
 * the separator of the system's language, which is `;` in Portuguese, and needs the BOM to read accents.
 */
export function reportCsv(report: LumynReport, t: Dict, locale: Locale): string {
  const columns = t.csvColumns;
  const rows: Cell[][] = [Object.values(columns)];
  // Built by column name, so a value can't end up under the wrong heading.
  const add = (row: Partial<Record<keyof typeof columns, Cell>>) =>
    rows.push((Object.keys(columns) as Array<keyof typeof columns>).map((key) => row[key]));

  for (const spec of report.specs) {
    const where = { file: spec.relativePath, project: spec.project ?? report.environment.browser?.name };
    if (spec.error) add({ ...where, result: t.specError, error: cutText(spec.error, MAX_ERROR) });
    for (const test of spec.tests) {
      const category = failureCategory(test);
      const change = report.history?.tests[test.id]?.change;
      const hint = test.analysis?.[0];
      const error = errorSummary(test);
      add({
        ...where,
        result: test.flaky ? t.status.flaky : t.status[test.status],
        test: test.title,
        suite: test.titlePath.slice(0, -1).join(' › '),
        severity: test.severity && t.severities[test.severity],
        owner: test.owner,
        feature: [test.epic, test.feature, test.story].filter(Boolean).join(' › '),
        duration: Math.round(test.durationMs),
        attempts: test.attempts.length,
        change: change && t.csvChanges[change],
        category: category && t.categories[category]?.[0],
        error: error && cutText(error, MAX_ERROR),
        cause: hint && t.hint(hint).cause,
        quarantine: inQuarantine(test) ? test.quarantine?.reason || t.quarantineTitle : undefined,
        issue: test.links?.find((link) => link.type === 'issue')?.url ?? test.quarantine?.issue,
      });
    }
  }
  const separator = locale === 'pt' ? ';' : ',';
  return `\ufeff${rows.map((row) => row.map(csvCell).join(separator)).join('\r\n')}\r\n`;
}

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.csv`;
  link.click();
  // The browser reads the address after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Opens the print dialog, which prints `PrintSummary`. Browsers suggest the page title as the name of the PDF. */
export function printSummary(name: string) {
  const title = document.title;
  document.title = name;
  window.addEventListener('afterprint', () => (document.title = title), { once: true });
  window.print();
}
