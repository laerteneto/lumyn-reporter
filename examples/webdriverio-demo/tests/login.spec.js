import { $, browser, expect } from '@wdio/globals';
import { lumyn } from '@lumyn/webdriverio/api';

/** This spec is plain JavaScript on purpose: Lumyn works with JavaScript and TypeScript projects. */
const APP_URL = process.env.LUMYN_DEMO_APP_URL ?? new URL('../../shop-app/index.html', import.meta.url).href;

describe('Login @auth', () => {
  beforeEach(async () => {
    await browser.url(APP_URL);
  });

  it('signs in with valid credentials @smoke', async () => {
    lumyn.meta({
      severity: 'critical',
      tms: 'https://example.com/test-cases/LOGIN-1',
      epic: 'Accounts',
      feature: 'Login',
      parameters: { user: 'ana@lumyn.dev' },
    });
    await $('#email').setValue('ana@lumyn.dev');
    await $('#password').setValue('secret');
    await $('#login-btn').click();
    await expect($('#welcome')).toHaveText('Welcome, ana@lumyn.dev');
  });

  it('shows an error with a wrong password', async () => {
    await $('#email').setValue('ana@lumyn.dev');
    await $('#password').setValue('wrong');
    await $('#login-btn').click();
    await expect($('#login-error')).toBeDisplayed();
  });

  it.skip('supports single sign-on (not implemented yet)', async () => {});
});
