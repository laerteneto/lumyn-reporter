import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ResultsWriter,
  buildReport,
  failuresMarkdown,
  testFailureMarkdown,
  writeReport,
  type LumynSpecResult,
} from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

const failing = makeTest('calculates the total', {
  status: 'failed',
  severity: 'critical',
  feature: 'Cart',
  location: { file: 'cypress/e2e/cart.cy.js', line: 12 },
  attempts: [
    attempt({
      status: 'failed',
      error: {
        name: 'AssertionError',
        message: 'expected 26.3 to equal 25.4 ```not a fence```',
        stack: [
          'AssertionError: expected 26.3 to equal 25.4',
          '    at Context.eval (cypress/e2e/cart.cy.js:34:26)',
          '    at runner (http://localhost/__cypress/runner/cypress_runner.js:1:1)',
        ].join('\n'),
        codeFrame: {
          frame: '> 34 |   expect(total).to.equal(25.4);',
          file: 'cart.cy.js',
          line: 34,
          column: 3,
          language: 'js',
        },
      },
      steps: [
        {
          id: '1',
          name: 'visit',
          message: 'index.html',
          state: 'passed',
          kind: 'parent',
          startedAt: 1,
          hook: 'before each',
        },
        { id: '2', name: 'get', message: '#total', state: 'passed', kind: 'parent', startedAt: 2 },
        {
          id: '3',
          name: 'assert',
          message: 'expected 26.3 to equal 25.4',
          state: 'failed',
          kind: 'child',
          startedAt: 3,
        },
        { id: '4', name: 'log', message: 'after the failure', state: 'passed', kind: 'parent', startedAt: 4 },
      ],
      console: [
        { level: 'log', source: 'app', message: 'noise', timestamp: 1 },
        { level: 'error', source: 'app', message: 'Price service unavailable', timestamp: 2 },
      ],
      screenshots: [{ name: 'failure', path: 'attachments/run/failure.png', contentType: 'image/png' }],
    }),
  ],
});

function reportOf(specs: LumynSpecResult[]) {
  return buildReport({ runs: [], specs });
}

describe('failuresMarkdown', () => {
  const report = reportOf([
    spec('cypress/e2e/cart.cy.js', [failing, makeTest('adds a product')]),
    spec('cypress/e2e/broken.cy.js', [], { error: 'SyntaxError: Unexpected token' }),
  ]);
  const text = failuresMarkdown(report);

  it('gives each failed test its error, code, steps up to the failure, console and files', () => {
    expect(text).toContain('## 1. Suite › calculates the total');
    expect(text).toContain('- File: `cypress/e2e/cart.cy.js:12`');
    expect(text).toContain('assertion failed');
    expect(text).toContain('severity critical · feature Cart');
    expect(text).toContain('### Code (`cart.cy.js:34:3`)');
    expect(text).toContain('- (before each) visit `index.html`');
    expect(text).toContain('- assert `expected 26.3 to equal 25.4` **FAILED**');
    expect(text).not.toContain('after the failure'); // steps stop at the failure
    expect(text).toContain('- [error] Price service unavailable');
    expect(text).not.toContain('noise'); // only errors and warnings
    expect(text).toContain('- Screenshot: `attachments/run/failure.png`');
  });

  it('keeps the useful stack frames and never breaks its own code blocks', () => {
    expect(text).toContain('at Context.eval (cypress/e2e/cart.cy.js:34:26)');
    expect(text).not.toContain('cypress_runner.js');
    expect(text).toContain('````text\nAssertionError: expected 26.3 to equal 25.4 ```not a fence```');
  });

  it('lists the spec files that could not run and leaves out tests that passed', () => {
    expect(text).toContain('## Spec files that could not run');
    expect(text).toContain('SyntaxError: Unexpected token');
    expect(text).not.toContain('adds a product');
  });

  it('says so when nothing failed', () => {
    expect(failuresMarkdown(reportOf([spec('a.cy.js', [makeTest('passes')])]))).toContain(
      'No test failed in this run.',
    );
  });
});

describe('testFailureMarkdown', () => {
  it('copies one failure with the context of the run', () => {
    const report = reportOf([spec('cypress/e2e/cart.cy.js', [failing])]);
    const text = testFailureMarkdown(report, failing.id)!;
    expect(text.startsWith('# Failed test: calculates the total')).toBe(true);
    expect(text).toContain('## Suite › calculates the total');
    expect(text).toContain('- Run: ');
  });

  it('lists the requests that failed, and only those', () => {
    const withRequests = makeTest('loads the orders', {
      status: 'failed',
      attempts: [
        attempt({
          status: 'failed',
          error: { name: 'AssertionError', message: 'expected 0 to equal 3' },
          requests: [
            { method: 'GET', url: 'https://api.shop.test/user', status: 200, startedAt: 1_010 },
            { method: 'GET', url: 'https://api.shop.test/orders', status: 503, startedAt: 1_020 },
            { method: 'POST', url: 'https://api.shop.test/track', startedAt: 1_030, error: 'net::ERR_FAILED' },
            { method: 'GET', url: 'https://api.shop.test/coupon', status: 404, startedAt: 1_040, stubbed: true },
          ],
        }),
      ],
    });
    const text = testFailureMarkdown(reportOf([spec('orders.cy.js', [withRequests])]), withRequests.id)!;
    expect(text).toContain('### Requests that failed');
    expect(text).toContain('- GET `https://api.shop.test/orders`: 503');
    expect(text).toContain('- POST `https://api.shop.test/track`: no answer (net::ERR_FAILED)');
    expect(text).toContain('- GET `https://api.shop.test/coupon`: 404, answered by the test itself');
    expect(text).not.toContain('api.shop.test/user');
  });

  it('has nothing to copy for a test that passed', () => {
    const passing = makeTest('passes');
    expect(testFailureMarkdown(reportOf([spec('a.cy.js', [passing])]), passing.id)).toBeUndefined();
  });
});

describe('writeReport', () => {
  it('writes failures.md next to the report', () => {
    const results = mkdtempSync(join(tmpdir(), 'lumyn-failures-'));
    const out = mkdtempSync(join(tmpdir(), 'lumyn-failures-out-'));
    new ResultsWriter(results).writeSpec(spec('cypress/e2e/cart.cy.js', [failing]));
    writeReport({ resultsDir: results, outDir: out, templateHtml: '<script>__LUMYN_DATA__</script>' });
    expect(readFileSync(join(out, 'failures.md'), 'utf8')).toContain('## 1. Suite › calculates the total');
  });
});
