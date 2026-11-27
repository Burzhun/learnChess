import { expect, test } from '@playwright/test';
test('dragging a piece plays through chess-core legality', async ({ page }) => {
  await page.goto('/analysis');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page.locator('#study-board-square-e2').scrollIntoViewIfNeeded();
  const source = await page.locator('#study-board-square-e2').boundingBox();
  const target = await page.locator('#study-board-square-e4').boundingBox();
  if (!source || !target) throw new Error('Board squares not found');
  await page.mouse.move(
    source.x + source.width / 2,
    source.y + source.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height / 2,
    { steps: 12 },
  );
  await page.mouse.up();
  await expect(page.getByTestId('fen')).toContainText('4P3');
});
test('promotion dialog supports knight underpromotion', async ({ page }) => {
  await page.goto('/analysis');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page
    .getByText('Import, export and saved studies', { exact: true })
    .click();
  await page.getByLabel('Import text').fill('7k/P7/8/8/8/8/8/7K w - - 0 1');
  await page.getByRole('button', { name: 'Import study', exact: true }).click();
  await page.locator('#study-board-square-a7').click();
  await page.locator('#study-board-square-a8').click();
  await page
    .getByRole('dialog', { name: 'Choose promotion piece' })
    .getByRole('button', { name: 'Knight', exact: true })
    .click();
  await expect(page.getByTestId('fen')).toContainText('N6k');
  await expect(page.getByLabel('Play a move')).toBeDisabled();
});
test.describe('touch interaction', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test('tapping source and destination plays a legal move', async ({
    page,
  }) => {
    await page.goto('/analysis');
    await expect(page.getByLabel('Play a move')).toBeEnabled();
    await page.locator('#study-board-square-e2').tap();
    await page.locator('#study-board-square-e4').tap();
    await expect(page.getByTestId('fen')).toContainText('4P3');
  });
});
