import { test, expect } from '@playwright/test';
test('real WASM worker analyzes two positions with legal suggestions and ignores stale navigation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({
    timeout: 20000,
  });
  const initial = await page.getByTestId('fen').textContent();
  await expect(page.getByTestId('engine-result')).toHaveAttribute(
    'data-fen',
    initial!,
  );
  await page
    .getByRole('button', { name: 'Add suggestion 1', exact: true })
    .click();
  await expect(page.getByTestId('fen')).not.toHaveText(initial!);
  await expect(page.getByTestId('engine-result')).toHaveAttribute(
    'data-fen',
    (await page.getByTestId('fen').textContent())!,
    { timeout: 20000 },
  );
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByTestId('engine-result')).toHaveAttribute(
    'data-fen',
    initial!,
    { timeout: 20000 },
  );
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await expect(page.getByTestId('engine-status')).toContainText('Engine off');
  expect(errors).toEqual([]);
});
test('worker load failure is recoverable and board remains usable', async ({
  page,
}) => {
  await page.route('**/engine/*.js', (route) => route.abort());
  await page.goto('/analysis');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await expect(page.getByTestId('engine-status')).toContainText('unavailable', {
    timeout: 20000,
  });
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('fen')).toContainText('4P3');
  await page.unroute('**/engine/*.js');
  await page.getByRole('button', { name: 'Retry analysis' }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({
    timeout: 20000,
  });
});
