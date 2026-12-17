const { test, expect } = require('@playwright/test');

test.describe('To-do list', () => {
  test('adding an item shows it in the list', async ({ page }) => {
    await page.goto('/todos');
    await page.getByPlaceholder('What needs doing?').fill('Buy milk');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Buy milk')).toBeVisible();
  });

  test('ticking an item marks it as done', async ({ page }) => {
    await page.goto('/todos');
    await page.getByPlaceholder('What needs doing?').fill('Walk the dog');
    await page.keyboard.press('Enter');
    await page.getByRole('checkbox', { name: 'Walk the dog' }).check();
    await expect(page.getByRole('checkbox', { name: 'Walk the dog' })).toBeChecked();
    await expect(page.getByText('0 items left')).toBeVisible();
  });

  test('deleting an item removes it', async ({ page }) => {
    await page.goto('/todos');
    await page.getByPlaceholder('What needs doing?').fill('Call the bank');
    await page.keyboard.press('Enter');
    await page.getByText('Call the bank').hover();
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Call the bank')).toHaveCount(0);
  });

  test.describe('Filters', () => {
    test('"Done" shows only finished items', async ({ page }) => {
      await page.goto('/todos');
      await page.getByPlaceholder('What needs doing?').fill('Water plants');
      await page.keyboard.press('Enter');
      await page.getByPlaceholder('What needs doing?').fill('Pay rent');
      await page.keyboard.press('Enter');
      await page.getByRole('checkbox', { name: 'Pay rent' }).check();
      await page.getByRole('link', { name: 'Done' }).click();
      await expect(page).toHaveURL(/\/todos\/done$/);
      await expect(page.getByText('Pay rent')).toBeVisible();
      await expect(page.getByText('Water plants')).not.toBeVisible();
    });

    test('"All" shows everything again', async ({ page }) => {
      await page.goto('/todos/done');
      await page.getByRole('link', { name: 'All' }).click();
      await expect(page).toHaveURL(/\/todos$/);
    });
  });
});