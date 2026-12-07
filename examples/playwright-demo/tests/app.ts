import type { Page } from '@playwright/test';

/** The demo app shared with the Cypress demo (opened straight from disk). */
export const APP_URL = new URL('../../shop-app/index.html', import.meta.url).href;

export async function login(page: Page) {
  await page.goto(APP_URL);
  await page.locator('#email').fill('ana@lumyn.dev');
  await page.locator('#password').fill('secret');
  await page.locator('#login-btn').click();
}
