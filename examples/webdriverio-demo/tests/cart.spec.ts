import { $, $$, browser, expect } from '@wdio/globals';
import { lumyn } from '@lumyn/webdriverio/api';
import { login } from './app.ts';

describe('Shopping cart @checkout', () => {
  beforeEach(async () => {
    await login();
  });

  it('adds products to the cart @smoke', async () => {
    await $('button[data-name="Notebook"]').click();
    await $('button[data-name="Pen"]').click();
    await expect($('#cart-count')).toHaveText('2');
    await expect($$('#cart li')).toBeElementsArrayOfSize(2);
  });

  it('calculates the cart total', async () => {
    lumyn.meta({
      severity: 'critical',
      owner: 'Ana Souza',
      description: 'The total must be the sum of every item in the cart.',
      issue: 'https://github.com/laerteneto/lumyn-reporter/issues/1',
      epic: 'Shop',
      feature: 'Cart',
      story: 'Totals',
      parameters: { products: ['Notebook', 'Pen'], expectedTotal: '25.40' },
    });
    await $('button[data-name="Notebook"]').click();
    await $('button[data-name="Pen"]').click();
    const items = await $$('#cart li').map((item) => item.getText());
    lumyn.attach('cart', { items, expectedTotal: '25.40' });
    await expect($('#cart-total')).toHaveText('25.40');
  });

  it('shows recommended products', async function () {
    // WebdriverIO answers requests over WebDriver BiDi, which Safari does not have.
    if (!browser.isBidi) this.skip();
    // The test answers the only request of the shop itself.
    const recommendations = await browser.mock('https://api.lumyn.test/recommendations');
    recommendations.respond(['Mouse', 'Desk lamp'], { headers: { 'access-control-allow-origin': '*' } });
    await $('#recommend').click();
    await expect($$('#recommendations li')).toBeElementsArrayOfSize(2);
  });

  describe('Checkout', () => {
    it('warns when the cart is empty', async () => {
      // A fixed wait and a selector that depends on position, on purpose: the bad practice detector points them out.
      await browser.pause(300);
      await $('#checkout').click();
      await expect($('#shop > p:nth-of-type(3)')).toHaveText('Your cart is empty');
    });

    it('places an order with many items', async () => {
      lumyn.meta({
        severity: 'blocker',
        owner: 'Bruno Lima',
        epic: 'Shop',
        feature: 'Checkout',
        story: 'Place order',
      });
      await lumyn.step('add every product', async () => {
        for (const button of await $$('.add').getElements()) await button.click();
      });
      await $('#checkout').click();
      await expect($('#checkout-msg')).toHaveText('Order placed!');
    });
  });
});
