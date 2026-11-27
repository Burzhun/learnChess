import { test, expect } from '@playwright/test';
test('branching retains both children and selecting them restores the board', async ({
  page,
}) => {
  await page.goto('/analysis');
  const play = async (move: string) => {
    await page.getByLabel('Play a move').fill(move);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
  };
  await play('e2e4');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await play('d2d4');
  await page
    .getByText('All variations (keyboard navigation)', { exact: true })
    .click();
  const tree = page.getByRole('region', { name: 'Variation tree' });
  await tree.getByRole('button', { name: '1. e4', exact: true }).click();
  await expect(page.getByTestId('fen')).toContainText('4P3');
  await tree.getByRole('button', { name: '1. d4', exact: true }).click();
  await expect(page.getByTestId('fen')).toContainText('3P4');
});
