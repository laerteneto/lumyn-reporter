import { describe, expect, test } from 'vitest';
import { lumyn } from 'vitest-lumyn-reporter/api';
import { applyDiscount, cartTotal, checkout, formatPrice } from '../../unit-shop/cart.js';

const notebook = { name: 'Notebook', price: 19.9 };
const pen = { name: 'Pen', price: 5.5 };
const backpack = { name: 'Backpack', price: 42 };

describe('Cart @checkout', () => {
  test('formats prices @smoke', () => {
    expect(formatPrice(5.5)).toBe('$5.50');
  });

  test('calculates the cart total', () => {
    lumyn.meta({
      severity: 'critical',
      owner: 'Ana Souza',
      description: 'The total must be the sum of every item in the cart.',
      issue: 'https://github.com/laerteneto/lumyn-reporter/issues/1',
      epic: 'Shop',
      feature: 'Cart',
      story: 'Totals',
      parameters: { products: ['Notebook', 'Pen'], expectedTotal: 25.4 },
    });
    const items = lumyn.step('build the cart', () => [notebook, pen]);
    lumyn.attach('cart', { items, expectedTotal: 25.4 });
    lumyn.step('check the total', () => {
      expect(cartTotal(items)).toBe(25.4);
    });
  });

  describe('Checkout', () => {
    test('rejects an empty cart', () => {
      expect(() => checkout([])).toThrow('Cart is empty');
    });

    test('places an order with many items', async () => {
      lumyn.meta({ severity: 'blocker', owner: 'Bruno Lima', epic: 'Shop', feature: 'Checkout', story: 'Place order' });
      await lumyn.step('place the order', async () => {
        console.log('placing order with 3 items');
        expect(checkout([notebook, pen, backpack]).status).toBe('placed');
      });
    });
  });
});

describe('Discounts', () => {
  test.each([
    ['WELCOME10', 90],
    ['VIP20', 80],
    ['vip20', 80],
  ])('applies the %s code', (code, expected) => {
    lumyn.meta({ feature: 'Discounts', parameters: { code, total: 100, expected } });
    expect(applyDiscount(100, code)).toBe(expected);
  });

  test.todo('stacks two discount codes');
});
