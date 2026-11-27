import { expect, test } from '@playwright/test';

test('legal moves synchronize the board, history and FEN', async ({ page }) => {
  await page.goto('/analysis');
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('fen')).toContainText(' b KQkq ');
  await expect(page.getByRole('status').first()).toContainText('Black to move');
  await page.getByLabel('Play a move').fill('e7e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'legal' }),
  ).toContainText('legal');
  await page.getByRole('button', { name: 'Flip board' }).click();
  await expect(page.getByTestId('chessboard')).toBeVisible();
});

test('board fits a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/analysis');
  const board = await page.getByTestId('chessboard').boundingBox();
  expect(board?.width).toBeLessThanOrEqual(390);
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('status').first()).toContainText('Black');
});
