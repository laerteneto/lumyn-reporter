import { $, $$, expect } from '@wdio/globals';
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
    await $('button[data-name="Notebook"]').click();
    await $('button[data-name="Pen"]').click();
    await expect($('#cart-total')).toHaveText('25.40');
  });

  describe('Checkout', () => {
    it('warns when the cart is empty', async () => {
      await $('#checkout').click();
      await expect($('#checkout-msg')).toHaveText('Your cart is empty');
    });

    it('places an order with many items', async () => {
      for (const button of await $$('.add').getElements()) await button.click();
      await $('#checkout').click();
      await expect($('#checkout-msg')).toHaveText('Order placed!');
    });
  });
});
