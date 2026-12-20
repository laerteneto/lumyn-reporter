import { describe, expect, it } from 'vitest';
import { categorizeFailure } from '../src/index.js';

const error = (name: string, message: string) => ({ name, message });

describe('categorizeFailure', () => {
  it('detects WebdriverIO failures', () => {
    const cases: Array<[string, string, string]> = [
      ['Error', 'Expect $(`#cart-total`) to have text\n\nExpected: "25.40"\nReceived: "5.50"', 'assertion'],
      ['Error', 'Expect $$(`.add`) to be elements array of size\n\nExpected: 5\nReceived: 3', 'assertion'],
      ['Error', 'Expect $(`#nope`) to exist\n\nExpected: "exist"\nReceived: "not exist"', 'element'],
      ['Error', 'Expect $(`#error`) to be displayed\n\nExpected: "displayed"\nReceived: "not displayed"', 'element'],
      ['Error', 'Can\'t call click on element with selector "#nope" because element wasn\'t found', 'element'],
      ['Error', 'element ("#login-error") still not displayed after 600ms', 'element'],
      ['Error', 'element ("#nope") still not existing after 600ms', 'element'],
      ['Error', 'element ("#checkout") still not clickable after 600ms', 'element'],
      [
        'webdriverio(middleware): element did not become interactable',
        'Element <button id="checkout">Checkout</button> did not become interactable',
        'element',
      ],
      [
        'element click intercepted',
        'WebDriverError: element click intercepted: Element <button id="login-btn">...</button> is not clickable at point (52, 200). Other element would receive the click: <div id="cover"></div>',
        'element',
      ],
      ['stale element reference', 'WebDriverError: stale element reference: stale element not found', 'element'],
      ['Error', 'waitUntil condition timed out after 600ms', 'timeout'],
      [
        'Error',
        'Timeout of 700ms exceeded. The execution in the test "Errors test timeout" took too long. Try to reduce the run time or increase your timeout for test specs (https://webdriver.io/docs/timeouts).',
        'timeout',
      ],
      ['Error', 'boom in the test', 'other'],
    ];
    for (const [name, message, category] of cases) {
      expect(categorizeFailure(error(name, message)), message).toBe(category);
    }
  });

  it('detects Cypress failures', () => {
    expect(
      categorizeFailure(
        error(
          'AssertionError',
          "Timed out retrying after 4000ms: expected '<span#cart-total>' to have text '25.40', but the text was '5.50'",
        ),
      ),
    ).toBe('assertion');
    expect(
      categorizeFailure(
        error(
          'AssertionError',
          'Timed out retrying after 1000ms: Expected to find element: `#admin-panel`, but never found it.',
        ),
      ),
    ).toBe('element');
    expect(
      categorizeFailure(
        error(
          'TypeError',
          'The following error originated from your application code, not from Cypress.\n\n  > Cannot read properties of undefined',
        ),
      ),
    ).toBe('app-error');
    expect(
      categorizeFailure(
        error('CypressError', '`cy.request()` failed trying to load:\n\nhttp://localhost:1/api\n\nECONNREFUSED'),
      ),
    ).toBe('network');
  });

  it('detects Playwright failures', () => {
    const assertion = `expect(locator).toHaveText(expected) failed

Locator:  locator('#cart-total')
Expected: "25.40"
Received: "5.50"
Timeout:  2000ms

Call log:
  - Expect "toHaveText" with timeout 2000ms
  - waiting for locator('#cart-total')`;
    expect(categorizeFailure(error('Error', assertion))).toBe('assertion');
    expect(
      categorizeFailure(
        error('Error', 'expect(locator).toBeVisible() failed\n\nExpected: visible\nReceived: <element(s) not found>'),
      ),
    ).toBe('element');
    expect(
      categorizeFailure(
        error('Error', "locator.click: Timeout 30000ms exceeded.\nCall log:\n  - waiting for locator('#missing')"),
      ),
    ).toBe('element');
    expect(categorizeFailure(error('Error', 'Test timeout of 30000ms exceeded.'))).toBe('timeout');
    expect(categorizeFailure(error('Error', 'page.goto: Timeout 30000ms exceeded.'))).toBe('timeout');
    expect(categorizeFailure(error('Error', 'page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/'))).toBe(
      'network',
    );
  });

  it('treats runtime errors thrown by the code under test as application errors (unit tests)', () => {
    expect(categorizeFailure(error('TypeError', "Cannot read properties of undefined (reading 'rate')"))).toBe(
      'app-error',
    );
    expect(categorizeFailure(error('ReferenceError', 'total is not defined'))).toBe('app-error');
  });

  it('falls back to other and ignores missing errors', () => {
    expect(categorizeFailure(error('Error', 'Something unexpected'))).toBe('other');
    expect(categorizeFailure(undefined)).toBeUndefined();
  });
});
