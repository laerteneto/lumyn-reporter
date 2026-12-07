import { expect, test } from '@playwright/test';
import { APP_URL } from './app';

test.describe('Login @auth', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(APP_URL);
  });

  test('signs in with valid credentials', { tag: '@smoke' }, async ({ page }) => {
    await page.locator('#email').fill('ana@lumyn.dev');
    await page.locator('#password').fill('secret');
    await page.locator('#login-btn').click();
    await expect(page.locator('#welcome')).toHaveText('Welcome, ana@lumyn.dev');
  });

  test('shows an error with a wrong password', async ({ page }) => {
    await page.locator('#email').fill('ana@lumyn.dev');
    await page.locator('#password').fill('wrong');
    await page.locator('#login-btn').click();
    await expect(page.locator('#login-error')).toBeVisible();
  });

  test.skip('supports single sign-on (not implemented yet)', async () => {});
});
