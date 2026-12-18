import { describe, expect, it } from 'vitest';
import type { LumynReport, LumynTest } from '@lumyn/schema';
import { exportName, reportCsv } from '../src/export';
import { dictionaries } from '../src/i18n';

const makeTest = (overrides: Partial<LumynTest>): LumynTest => ({
  id: 'a',
  title: 'adds a product',
  titlePath: ['Shop', 'Cart', 'adds a product'],
  fullTitle: 'Shop › Cart › adds a product',
  status: 'passed',
  flaky: false,
  durationMs: 1200.4,
  tags: [],
  attempts: [],
  ...overrides,
});

const failedWith = (message: string) => [
  {
    index: 0,
    status: 'failed' as const,
    startedAt: 0,
    durationMs: 1,
    steps: [],
    screenshots: [],
    category: 'assertion' as const,
    error: { name: 'Error', message },
  },
];

const makeReport = (tests: LumynTest[], specError?: string) =>
  ({
    title: 'Loja São João',
    startedAt: new Date(2026, 11, 8, 12).getTime(),
    environment: { framework: { name: 'cypress' }, browser: { name: 'chrome' } },
    specs: [{ id: 's', relativePath: 'cart.cy.js', tests, ...(specError ? { error: specError } : {}) }],
  }) as unknown as LumynReport;

/** The rows below the headings, without the BOM. */
const rows = (report: LumynReport, locale: 'en' | 'pt' = 'en') =>
  reportCsv(report, dictionaries[locale], locale).slice(1).trimEnd().split('\r\n').slice(1);

describe('exportName', () => {
  it('names the file after the report and the day the tests ran', () => {
    expect(exportName(makeReport([]))).toBe('loja-sao-joao-2026-12-08');
    expect(exportName({ title: '測試', startedAt: new Date(2026, 0, 2, 12).getTime() })).toBe('lumyn-2026-01-02');
  });
});

describe('reportCsv', () => {
  it('writes one row per test, with the BOM Excel needs to read accents', () => {
    const csv = reportCsv(makeReport([makeTest({}), makeTest({ id: 'b', flaky: true })]), dictionaries.en, 'en');
    expect(csv.startsWith('\ufeffResult,Test,Suite,File,')).toBe(true);
    expect(rows(makeReport([makeTest({}), makeTest({ id: 'b', flaky: true })]))).toEqual([
      'Passed,adds a product,Shop › Cart,cart.cy.js,chrome,,,,1200,0,,,,,,',
      'Flaky,adds a product,Shop › Cart,cart.cy.js,chrome,,,,1200,0,,,,,,',
    ]);
  });

  it('follows the language of the report, with the separator Excel expects in it', () => {
    const csv = reportCsv(makeReport([makeTest({})]), dictionaries.pt, 'pt');
    expect(csv).toContain('Resultado;Teste;Suíte;');
    expect(csv).toContain('Passou;adds a product;');
  });

  it('quotes separators and quotes, and keeps an error of many lines in its row', () => {
    const report = makeReport([makeTest({ status: 'failed', attempts: failedWith('expected "a",\n  got "b"') })]);
    expect(rows(report)).toHaveLength(1);
    expect(rows(report)[0]).toContain(',Assertion failed,"Error: expected ""a"", got ""b""",');
  });

  it('never lets a title run as a formula in the spreadsheet', () => {
    for (const title of ['=HYPERLINK("http://evil.example")', '+1', '-1', '@SUM(A1)', '  =1+1']) {
      const [row] = rows(makeReport([makeTest({ title })]));
      expect(row).toMatch(/^Passed,"?'[=+\-@]/);
    }
  });

  it('has a row for a spec file that could not run, which has no tests', () => {
    expect(rows(makeReport([], 'SyntaxError: boom'))).toEqual([
      'This spec failed to run,,,cart.cy.js,chrome,,,,,,,,SyntaxError: boom,,,',
    ]);
  });

  it('gives the reason of an active quarantine only', () => {
    const quarantine = { reason: 'known bug', issue: 'https://example.com/1' };
    expect(rows(makeReport([makeTest({ quarantine })]))[0]).toMatch(/,known bug,https:\/\/example\.com\/1$/);
    expect(rows(makeReport([makeTest({ quarantine: { ...quarantine, expired: true } })]))[0]).not.toContain(
      'known bug',
    );
  });
});
