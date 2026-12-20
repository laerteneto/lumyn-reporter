import { $, browser, expect } from '@wdio/globals';
import { lumyn } from '@lumyn/webdriverio/api';

const APP_URL = new URL('../../shop-app/index.html', import.meta.url).href;

describe('Shop @jasmine', () => {
  beforeEach(async () => {
    await browser.url(APP_URL);
    await $('#email').setValue('ana@lumyn.dev');
    await $('#password').setValue('secret');
    await $('#login-btn').click();
  });

  it('signs in with valid credentials @smoke', async () => {
    lumyn.meta({ severity: 'critical', feature: 'Login' });
    await expect($('#welcome')).toHaveText('Welcome, ana@lumyn.dev');
  });

  it('calculates the cart total', async () => {
    lumyn.meta({ severity: 'critical', owner: 'Ana Souza', feature: 'Cart' });
    await lumyn.step('add two products', async () => {
      await $('button[data-name="Notebook"]').click();
      await $('button[data-name="Pen"]').click();
    });
    await expect($('#cart-total')).toHaveText('25.40');
  });

  it('warns when the cart is empty', async () => {
    await $('#checkout').click();
    await expect($('#checkout-msg')).toHaveText('Your cart is empty');
  });

  xit('supports single sign-on (not implemented yet)', async () => {});
});
