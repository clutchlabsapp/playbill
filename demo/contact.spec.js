const { test, expect } = require('@playwright/test');

test.describe('Contact form', () => {
  test('sending a message shows a confirmation', async ({ page }) => {
    await page.goto('/contact');
    await page.getByLabel('Email').fill('sam@example.com');
    await page.getByLabel('Message').fill('Hello there!');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Thanks, we got your message')).toBeVisible();
  });

  test('a missing email shows an error', async ({ page }) => {
    await page.goto('/contact');
    await page.getByLabel('Message').fill('Hello there!');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Please enter your email')).toBeVisible();
    await expect(page).toHaveURL(/\/contact$/);
  });
});