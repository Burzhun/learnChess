import { test, expect } from '@playwright/test';
test('coaching works with engine disabled and makes no AI requests', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/ai')) requests.push(request.url());
  });
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page.getByRole('tab', { name: 'Coach', exact: true }).click();
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('local-coach')).toContainText(
    'knight leaves its starting square',
  );
  expect(requests).toEqual([]);
});
test('candidate PV playback creates a legal study path', async ({ page }) => {
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({
    timeout: 20000,
  });
  await page
    .getByRole('button', { name: /Replay candidate 1 through/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Coach', exact: true }).click();
  await expect(page.getByRole('status').first()).toContainText('Black to move');
  await expect(page.getByTestId('local-coach')).not.toContainText(
    'Select a move',
  );
});
