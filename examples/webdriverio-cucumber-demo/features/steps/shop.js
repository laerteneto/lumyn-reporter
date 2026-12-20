import { Given, Then, When } from '@wdio/cucumber-framework';
import { $, browser, expect } from '@wdio/globals';
import { lumyn } from '@lumyn/webdriverio/api';

const APP_URL = new URL('../../../shop-app/index.html', import.meta.url).href;

Given('I am signed in as {string}', async (email) => {
  await browser.url(APP_URL);
  await $('#email').setValue(email);
  await $('#password').setValue('secret');
  await $('#login-btn').click();
});

Then('I see the welcome for {string}', async (email) => {
  lumyn.meta({ severity: 'critical', feature: 'Login' });
  await expect($('#welcome')).toHaveText(`Welcome, ${email}`);
});

When('I add the {string} to the cart', async (product) => {
  await $(`button[data-name="${product}"]`).click();
});

Then('the cart total is {string}', async (total) => {
  lumyn.meta({ severity: 'critical', owner: 'Ana Souza', feature: 'Cart' });
  await expect($('#cart-total')).toHaveText(total);
});

let looks = 0;
Then('the shop has loaded, on the second look', async () => {
  looks += 1;
  // Fails on the first attempt, passes on the retry: simulates a race condition.
  await expect($('h1')).toHaveText(looks === 1 ? 'Lumyn Store' : 'Lumyn Shop');
});

// "I pay with a gift card" has no step definition on purpose: the report shows the scenario as failed, with
// Cucumber's own message, and the step after it as not run.
When('I never run', async () => {});
