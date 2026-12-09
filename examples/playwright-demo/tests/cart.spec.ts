// The Lumyn fixture also records the browser console (errors, warnings, page errors).
import { expect, test } from '@lumyn/playwright/fixture';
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

  test(
    'calculates the cart total',
    {
      annotation: [
        { type: 'severity', description: 'critical' },
        { type: 'owner', description: 'Ana Souza' },
        { type: 'description', description: 'The total must be the sum of every item in the cart.' },
        { type: 'issue', description: 'https://github.com/laerteneto/lumyn-reporter/issues/1' },
        { type: 'epic', description: 'Shop' },
        { type: 'feature', description: 'Cart' },
        { type: 'story', description: 'Totals' },
        { type: 'parameter', description: 'products=Notebook, Pen' },
        { type: 'parameter', description: 'expectedTotal=25.40' },
      ],
    },
    async ({ page }, testInfo) => {
      await page.locator('.product', { hasText: 'Notebook' }).getByRole('button').click();
      await page.locator('.product', { hasText: 'Pen' }).getByRole('button').click();
      const items = await page.locator('#cart li').allTextContents();
      await testInfo.attach('cart', {
        body: JSON.stringify({ items, expectedTotal: '25.40' }, null, 2),
        contentType: 'application/json',
      });
      await expect(page.locator('#cart-total')).toHaveText('25.40', { timeout: 2000 });
    },
  );

  test('shows recommended products', async ({ page }) => {
    await page.route('https://api.lumyn.test/recommendations', (route) =>
      route.fulfill({ json: ['Mouse', 'Desk lamp'], headers: { 'access-control-allow-origin': '*' } }),
    );
    await page.locator('#recommend').click();
    await expect(page.locator('#recommendations li')).toHaveCount(2);
  });

  test.describe('Checkout', () => {
    test('warns when the cart is empty', async ({ page }) => {
      // A fixed wait and a selector that depends on position, on purpose: the bad practice detector points them out.
      await page.waitForTimeout(300);
      await page.locator('#checkout').click();
      await expect(page.locator('#shop > p:nth-of-type(3)')).toHaveText('Your cart is empty');
    });

    test(
      'places an order with many items',
      {
        annotation: [
          { type: 'severity', description: 'blocker' },
          { type: 'owner', description: 'Bruno Lima' },
          { type: 'epic', description: 'Shop' },
          { type: 'feature', description: 'Checkout' },
          { type: 'story', description: 'Place order' },
        ],
      },
      async ({ page }) => {
        await test.step('add every product', async () => {
          for (const button of await page.locator('.add').all()) await button.click();
        });
        await page.locator('#checkout').click();
        await expect(page.locator('#checkout-msg')).toHaveText('Order placed!', { timeout: 2000 });
      },
    );
  });
});
