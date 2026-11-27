import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Night Analyst aligns the board, continuation, move history and coach with saved theme controls', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1536, height: 1024 });
  await page.goto('/play');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page.getByLabel('Review my move before sending').check();
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(
    navigation.getByRole('link', { name: 'Play Stockfish', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(
    page.getByRole('combobox', { name: 'Page theme', exact: true }),
  ).toHaveValue('dark');
  await expect(
    page.getByRole('combobox', { name: 'Board colors', exact: true }),
  ).toHaveValue('brown');
  await expect(
    page.getByRole('combobox', { name: 'Coaching level', exact: true }),
  ).toHaveCount(0);
  await page.getByLabel('Play a move').fill('g1f3');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  await expect(page.getByTestId('continuation-board')).toBeVisible({
    timeout: 20000,
  });
  const board = (await page.getByTestId('chessboard').boundingBox())!;
  const preview = (await page.getByTestId('continuation-board').boundingBox())!;
  const history = (await page
    .getByRole('listbox', { name: 'Game move history', exact: true })
    .boundingBox())!;
  const coach = (await page
    .getByRole('region', { name: 'Engine', exact: true })
    .boundingBox())!;
  expect(Math.abs(board.y - preview.y)).toBeLessThan(3);
  expect(Math.abs(board.y - coach.y)).toBeLessThan(3);
  expect(preview.width).toBeLessThan(board.width * 0.65);
  expect(history.x).toBeGreaterThanOrEqual(board.x + board.width);
  expect(history.y).toBeGreaterThan(preview.y + preview.height);
  expect(coach.x).toBeGreaterThan(history.x + history.width);
  const fen = (await page.getByTestId('fen').textContent())!;
  await page
    .getByRole('button', { name: 'Toggle dark mode', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTestId('fen')).toHaveText(fen);
  await page
    .getByRole('button', { name: 'Toggle dark mode', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(
    page.getByRole('button', { name: 'Confirm move', exact: true }),
  ).toBeEnabled({ timeout: 20000 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: '.cache/qa/night-analyst-desktop.png',
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Page theme', exact: true }),
  ).toHaveValue('dark');
  await navigation.getByRole('link', { name: 'Study', exact: true }).click();
  await expect(
    navigation.getByRole('link', { name: 'Study', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
});

test('Night Analyst navigation and both themes remain usable at mobile and tablet widths', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/analysis');
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page.getByLabel('Play a move').fill('e2e4');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  for (const width of [390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    const board = (await page.getByTestId('chessboard').boundingBox())!;
    expect(board.width).toBeGreaterThan(250);
    expect(board.x + board.width).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['dark', 'light']) {
    await page
      .getByRole('combobox', { name: 'Page theme', exact: true })
      .selectOption(theme);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: '.cache/qa/night-analyst-mobile-' + theme + '.png',
      fullPage: true,
    });
  }
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Page theme', exact: true }),
  ).toHaveValue('light');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Account', exact: true })
    .click();
  await expect(
    page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Account', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
});
