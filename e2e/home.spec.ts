import { expect, test } from '@playwright/test';

test('homepage renders without an API key', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Understand whyevery move matters.',
  );
  await page.getByRole('link', { name: 'Start analyzing — free' }).click();
  await expect(page).toHaveURL(/\/analysis$/);
});
