const { test, expect } = require('@playwright/test');

test.describe('Shopping cart', () => {
  test('a new visitor starts with an empty cart', async ({ page }) => {
    await page.goto('/shop');
    await expect(page.getByTestId('cart-count')).toHaveText('0');
  });

  test('adding a product updates the cart count', async ({ page }) => {
    await page.goto('/shop');
    await page.getByRole('button', { name: 'Add Blue Mug to cart' }).click();
    await expect(page.getByTestId('cart-count')).toHaveText('1');
  });

  test('changing the quantity updates the total', async ({ page }) => {
    await page.goto('/shop');
    await page.getByRole('button', { name: 'Add Blue Mug to cart' }).click();
    await page.getByRole('link', { name: 'Cart' }).click();
    await page.getByLabel('Quantity').fill('3');
    await expect(page.getByTestId('cart-total')).toContainText('$36.00');
  });

  test('checking out with a full form shows a thank-you page', async ({ page }) => {
    await page.goto('/shop');
    await page.getByRole('button', { name: 'Add Blue Mug to cart' }).click();
    await page.getByRole('link', { name: 'Cart' }).click();
    await page.getByRole('button', { name: 'Check out' }).click();
    await test.step('Fill in the delivery form', async () => {
      await page.getByLabel('Name').fill('Sam Rivera');
      await page.getByLabel('Address').fill('12 Oak Street');
    });
    await page.getByLabel('Delivery speed').selectOption('Standard');
    await page.getByLabel('Send me updates').uncheck();
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page).toHaveURL(/\/thank-you$/);
    await expect(page.getByRole('heading', { name: 'Thanks for your order!' })).toBeVisible();
  });

  test('the "Place order" button stays off until the form is filled in', async ({ page }) => {
    await page.goto('/shop/checkout');
    await expect(page.getByRole('button', { name: 'Place order' })).toBeDisabled();
    await page.getByLabel('Name').fill('Sam Rivera');
    await page.getByLabel('Address').fill('12 Oak Street');
    await expect(page.getByRole('button', { name: 'Place order' })).toBeEnabled();
  });
});