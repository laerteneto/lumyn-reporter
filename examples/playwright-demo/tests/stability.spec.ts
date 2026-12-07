// The Lumyn fixture also records the browser console (errors, warnings, page errors).
import { expect, test } from 'playwright-lumyn-reporter/fixture';
import { APP_URL } from './app';

test.describe('Stability', () => {
  test('loads the shop eventually (flaky on purpose)', async ({ page }) => {
    await page.goto(APP_URL);
    // Fails on the first attempt, passes on the retry — simulates a race condition.
    const expected = test.info().retry === 0 ? 'Lumyn Store' : 'Lumyn Shop';
    await expect(page.locator('h1')).toHaveText(expected, { timeout: 1000 });
  });
});
