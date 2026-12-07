import { expect, test } from '@playwright/test';
import { login } from './app';

test.describe('Shopping cart @checkout', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('adds products to the cart', { tag: '@smoke' }, async ({ page }) => {
    await page.locator('.product', { hasText: 'Notebook' }).getByRole('button').click();
    await page.locator('.product', { hasText: 'Pen' }).getByRole('button').click();
    await expect(page.locator('#cart-count')).toHaveText('2');
    await expect(page.locator('#cart li')).toHaveCount(2);
  });

  test('calculates the cart total', async ({ page }) => {
    await page.locator('.product', { hasText: 'Notebook' }).getByRole('button').click();
    await page.locator('.product', { hasText: 'Pen' }).getByRole('button').click();
    await expect(page.locator('#cart-total')).toHaveText('25.40', { timeout: 2000 });
  });

  test.describe('Checkout', () => {
    test('warns when the cart is empty', async ({ page }) => {
      await page.locator('#checkout').click();
      await expect(page.locator('#checkout-msg')).toHaveText('Your cart is empty');
    });

    test('places an order with many items', async ({ page }) => {
      await test.step('add every product', async () => {
        for (const button of await page.locator('.add').all()) await button.click();
      });
      await page.locator('#checkout').click();
      await expect(page.locator('#checkout-msg')).toHaveText('Order placed!', { timeout: 2000 });
    });
  });
});
