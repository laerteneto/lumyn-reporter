// The Lumyn fixture also records the browser console (errors, warnings, page errors).
import { expect, test } from 'playwright-lumyn-reporter/fixture';

/** This spec is plain JavaScript on purpose: Lumyn works with JavaScript and TypeScript projects. */
const APP_URL = new URL('../../shop-app/index.html', import.meta.url).href;

test.describe('Login @auth', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(APP_URL);
  });

  test(
    'signs in with valid credentials',
    {
      tag: '@smoke',
      annotation: [
        { type: 'severity', description: 'critical' },
        { type: 'tms', description: 'https://example.com/test-cases/LOGIN-1' },
        { type: 'epic', description: 'Accounts' },
        { type: 'feature', description: 'Login' },
        { type: 'parameter', description: 'user=ana@lumyn.dev' },
      ],
    },
    async ({ page }) => {
      await page.locator('#email').fill('ana@lumyn.dev');
      await page.locator('#password').fill('secret');
      await page.locator('#login-btn').click();
      await expect(page.locator('#welcome')).toHaveText('Welcome, ana@lumyn.dev');
    },
  );

  test('shows an error with a wrong password', async ({ page }) => {
    await page.locator('#email').fill('ana@lumyn.dev');
    await page.locator('#password').fill('wrong');
    await page.locator('#login-btn').click();
    await expect(page.locator('#login-error')).toBeVisible();
  });

  test.skip('supports single sign-on (not implemented yet)', async () => {});
});
