import { expect, test, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function move(page: Page, uci: string) {
  await page.getByLabel('Play a move').fill(uci);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}

test('AI-only revert undoes a complete turn and preserves the Black opening', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/play');
  await page.getByLabel('Review my move before sending').check();
  const revert = page.getByRole('button', { name: 'Revert move', exact: true });
  const start = (await page.getByTestId('fen').textContent())!;
  await expect(revert).toBeDisabled();
  await expect(
    page.getByRole('combobox', { name: 'Coaching level', exact: true }),
  ).toHaveCount(0);
  await move(page, 'e2e4');
  await expect(revert).toBeDisabled();
  await page
    .getByRole('button', { name: 'Show board animation', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Confirm move', exact: true }),
  ).toBeEnabled({ timeout: 25000 });
  const board = (await page.getByTestId('chessboard').boundingBox())!;
  for (const name of [
    'Confirm move',
    'Cancel move',
    'Revert move',
    'Restart',
    'Show position weaknesses',
    'Hide board animation',
  ]) {
    const button = (await page
      .getByRole('button', { name, exact: true })
      .boundingBox())!;
    expect(button.x).toBeGreaterThanOrEqual(board.x);
    expect(button.x + button.width).toBeLessThanOrEqual(
      board.x + board.width + 1,
    );
    expect(button.y).toBeGreaterThanOrEqual(board.y + board.height);
    expect(button.y).toBeLessThan(board.y + board.height + 160);
  }
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await revert.click();
  await expect(page.getByTestId('fen')).toHaveText(start);
  await expect(revert).toBeDisabled();
  await move(page, 'd2d4');
  await page.getByRole('button', { name: 'Cancel move', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Your side', exact: true })
    .selectOption('black');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  const opening = (await page.getByTestId('fen').textContent())!;
  await expect(revert).toBeDisabled();
  await page.getByLabel('Review my move before sending').check();
  await move(page, 'g8f6');
  await expect(
    page.getByRole('button', { name: 'Confirm move', exact: true }),
  ).toBeEnabled({ timeout: 25000 });
  await page.getByRole('button', { name: 'Confirm move', exact: true }).click();
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await revert.click();
  await expect(page.getByTestId('fen')).toHaveText(opening);
  await page.goto('/analysis');
  await expect(
    page.getByRole('button', { name: 'Restart', exact: true }),
  ).toHaveCount(0);
  await expect(revert).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Back', exact: true }),
  ).toBeVisible();
});

test('restart clears a move preview and cancels an outstanding opponent reply', async ({
  page,
}) => {
  await page.goto('/play');
  const start = (await page.getByTestId('fen').textContent())!;
  await page.getByLabel('Review my move before sending').check();
  await move(page, 'e2e4');
  await expect(
    page.getByRole('button', { name: 'Cancel move', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.getByTestId('fen')).toHaveText(start);
  await expect(
    page.getByRole('button', { name: 'Cancel move', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel('Review my move before sending'),
  ).not.toBeChecked();
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  const held: Route[] = [];
  await page.route('**/engine/*.js', (route) => {
    held.push(route);
  });
  await move(page, 'b1c3');
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  for (const route of held) await route.abort().catch(() => {});
  await page.unroute('**/engine/*.js');
  await expect(page.getByTestId('fen')).toHaveText(start);
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await expect(
    page
      .getByRole('listbox', { name: 'Game move history', exact: true })
      .getByRole('option'),
  ).toHaveCount(1);
  await move(page, 'a2a3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(page.getByTestId('fen')).toContainText('P7/1PPPPPPP');
  await expect(page.getByTestId('fen')).not.toContainText('2N5');
});

test('reverting while Stockfish loads cancels the reply and leaves the player able to move', async ({
  page,
}) => {
  await page.goto('/play');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await page.getByLabel('Review my move before sending').uncheck();
  const start = (await page.getByTestId('fen').textContent())!;
  const held: Route[] = [];
  await page.route('**/engine/*.js', (route) => {
    held.push(route);
  });
  await move(page, 'b1c3');
  await expect(page.getByTestId('game-status')).toContainText(
    'Stockfish is thinking',
  );
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Revert move', exact: true }).click();
  for (const route of held) await route.abort().catch(() => {});
  await page.unroute('**/engine/*.js');
  await expect(page.getByTestId('fen')).toHaveText(start);
  await expect(page.getByLabel('Play a move')).toBeEnabled();
  await move(page, 'a2a3');
  await expect(page.getByTestId('game-status')).toContainText('Your turn', {
    timeout: 25000,
  });
  await expect(page.getByTestId('fen')).toContainText('P7/1PPPPPPP');
  await expect(page.getByTestId('fen')).not.toContainText('2N5');
});

test('page themes persist separately from board colors and follow system changes on mobile', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto('/analysis');
  const theme = page.getByRole('combobox', { name: 'Page theme', exact: true });
  await theme.selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    'rgb(238, 242, 247)',
  );
  await page
    .getByRole('combobox', { name: 'Board colors', exact: true })
    .selectOption('purple');
  await page.reload();
  await expect(theme).toHaveValue('light');
  await expect(
    page.getByRole('combobox', { name: 'Board colors', exact: true }),
  ).toHaveValue('purple');
  await page.getByRole('tab', { name: 'Engine', exact: true }).click();
  await page
    .getByRole('button', { name: 'Turn engine off', exact: true })
    .click();
  await move(page, 'e2e4');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/light-study-controls.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/play');
  await page.getByLabel('Review my move before sending').check();
  await move(page, 'e2e4');
  await expect(
    page.getByRole('button', { name: 'Confirm move', exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: '.cache/qa/light-play-mobile.png',
    fullPage: true,
  });
  await theme.selectOption('system');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await theme.selectOption('dark');
  await page.reload();
  await expect(theme).toHaveValue('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
