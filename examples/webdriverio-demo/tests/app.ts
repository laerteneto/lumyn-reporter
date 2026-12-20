import { $, browser } from '@wdio/globals';

/** The demo app shared with the Cypress and Playwright demos (opened straight from disk). */
export const APP_URL = new URL('../../shop-app/index.html', import.meta.url).href;

export async function login(): Promise<void> {
  await browser.url(APP_URL);
  await $('#email').setValue('ana@lumyn.dev');
  await $('#password').setValue('secret');
  await $('#login-btn').click();
}
